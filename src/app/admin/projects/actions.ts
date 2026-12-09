"use server";


import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSuperAdmin, requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { createProject, updateProject } from "@/lib/resourceProjects";
import { createTeam, updateTeam } from "@/lib/resourceTeams";
import { LeadershipRuleError } from "@/lib/projectLeadershipRules";
import { ResourceCommandError } from "@/lib/resourceAssignments";
import { ProjectDepartmentError } from "@/lib/reporting/projectDepartments";
import { leadershipPercentage, setLeadershipAllocation } from "@/lib/project/leadershipAllocations";

function fail(message: string, path: string): never {
   redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`);
}

/** Project page path that keeps the user on the tab they submitted from. */
function projectPath(formData: FormData, projectId: number): string {
   return formData.get("returnTab") === "leadership" ? `/admin/projects/${projectId}?tab=leadership` : `/admin/projects/${projectId}`;
}

function withFlag(path: string, flag: string): string {
   return `${path}${path.includes("?") ? "&" : "?"}${flag}=1`;
}

/** Runs a domain command; rule violations become a friendly redirect, anything else still throws. */
async function runOrFail<T>(path: string, command: () => Promise<T>): Promise<T> {
   try {
      return await command();
   } catch (error) {
      if (error instanceof LeadershipRuleError || error instanceof ResourceCommandError || error instanceof ProjectDepartmentError) fail(error.message, path);
      throw error;
   }
}

/** Focused card on the project detail page: PMO leadership only, doesn't touch any other field. */
export async function updateProjectReportingAction(formData: FormData) {
   const user = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   const projectManagerUserId = formData.get("projectManagerUserId") ? Number(formData.get("projectManagerUserId")) : null;
   const hopUserId = formData.get("hopUserId") ? Number(formData.get("hopUserId")) : null;
   const field = String(formData.get("leadershipRole") ?? "");
   const namedField = field === "projectManagerUserId" || field === "hopUserId" || field === "deliveryManagerUserId" ? field : null;
   const selectedId = namedField && formData.get(namedField) ? Number(formData.get(namedField)) : null;
   await runOrFail(back, () => updateProject(projectId, { ...(namedField ? { [namedField]: selectedId } : { projectManagerUserId, hopUserId }), ...(selectedId ? { leadershipAllocationPercentages: { [selectedId]: leadershipPercentage(formData.get("allocationPercentage")) } } : {}) }, user.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(withFlag(back, "saved"));
}

/** Sets the head of a department from a project page. Only the department's HOD pointer changes, and it applies org-wide. */
export async function setDepartmentHeadAction(formData: FormData) {
   const actor = await requireCapability("canManageDepartments");
   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   if (!isSuperAdmin(actor)) fail("Only a Super Admin can change the head of department.", back);
   const departmentId = Number(formData.get("departmentId"));
   const hodId = formData.get("hodId") ? Number(formData.get("hodId")) : null;
   if (!departmentId) fail("Department is required.", back);

   if (hodId != null) {
      const candidate = await prisma.user.findUnique({ where: { id: hodId }, select: { isActive: true, isSuspended: true } });
      if (!candidate || !candidate.isActive || candidate.isSuspended) fail("The department head must be an active, non-suspended user.", back);
   }

   await prisma.$transaction(async (tx) => {
      const before = await tx.department.findUnique({ where: { id: departmentId }, select: { name: true, hodId: true } });
      if (!before) throw new Error("Department not found.");
      if (before.hodId === hodId) return;
      await tx.department.update({ where: { id: departmentId }, data: { hodId } });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: actor.id, action: before.hodId == null ? "DEPARTMENT_HOD_ASSIGNED" : "DEPARTMENT_HOD_CHANGED",
         targetUserId: hodId ?? undefined,
         details: `Department "${before.name}" (#${departmentId}) HOD: ${JSON.stringify({ before: before.hodId, after: hodId })} (changed from project #${projectId})`,
      });
   }, { isolationLevel: "Serializable" });

   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath("/admin/departments");
   redirect(withFlag(back, "saved"));
}

export async function createProjectAction(formData: FormData) {
   const user = await requireCapability("canCreateProjects");

   const projectCode = String(formData.get("projectCode") ?? "").trim();
   const name = String(formData.get("name") ?? "").trim();
   const clientName = String(formData.get("clientName") ?? "").trim() || null;
   const description = String(formData.get("description") ?? "").trim() || null;
   const projectManagerUserId = formData.get("projectManagerUserId")
      ? Number(formData.get("projectManagerUserId"))
      : null;
   const deliveryManagerUserId = formData.get("deliveryManagerUserId")
      ? Number(formData.get("deliveryManagerUserId"))
      : null;
   const developmentManagerUserId = formData.get("developmentManagerUserId")
      ? Number(formData.get("developmentManagerUserId"))
      : null;
   const initialTeamLeadUserIds = formData.getAll("teamLeadUserId")
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0);
   const startDate = formData.get("startDate") ? new Date(String(formData.get("startDate"))) : null;
   const expectedEndDate = formData.get("expectedEndDate")
      ? new Date(String(formData.get("expectedEndDate")))
      : null;
   const createUnitId = formData.get("unitId") ? Number(formData.get("unitId")) : null;

   if (!projectCode) fail("Project code is required.", "/admin/projects");
   if (!name) fail("Project name is required.", "/admin/projects");

   const existing = await prisma.project.findUnique({ where: { projectCode } });
   if (existing) fail("Project code already exists.", "/admin/projects");

   const project = await runOrFail("/admin/projects/new", () => {
      const percentages: Record<string, number> = {};
      const add = (id: number | null, raw: FormDataEntryValue | null) => {
         if (!id) return;
         const percent = leadershipPercentage(raw);
         if (percentages[id] !== undefined && percentages[id] !== percent) throw new LeadershipRuleError("Use the same allocation percentage when one person has multiple leadership roles on the project.");
         percentages[id] = percent;
      };
      add(projectManagerUserId, formData.get("projectManagerPercentage"));
      add(deliveryManagerUserId, formData.get("deliveryManagerPercentage"));
      add(developmentManagerUserId, formData.get("developmentManagerPercentage"));
      const leadPercentages = formData.getAll("teamLeadPercentage");
      formData.getAll("teamLeadUserId").forEach((id, index) => add(Number(id) || null, leadPercentages[index] ?? null));
      return createProject({
      projectCode,
      name,
      clientName,
      description,
      unitId: createUnitId,
      projectManagerUserId,
      deliveryManagerUserId,
      developmentManagerUserId,
      initialTeamLeadUserIds,
      startDate,
      expectedEndDate,
      createdBy: user.id,
      leadershipAllocationPercentages: percentages,
      departmentIds: formData.getAll("departmentIds").map(Number),
   }); });


   revalidatePath("/admin/departments");
   revalidatePath("/admin/projects");
   redirect(`/admin/projects/${project.id}?saved=1`);
}

export async function updateProjectAction(formData: FormData) {
   const user = await requireCapability("canEditProjects");

   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   if (!projectId) fail("Project ID is required.", "/admin/projects");

   const name = String(formData.get("name") ?? "").trim();
   const clientName = String(formData.get("clientName") ?? "").trim() || null;
   const description = String(formData.get("description") ?? "").trim() || null;
   const status = String(formData.get("status") ?? "ACTIVE") as
      | "PLANNED"
      | "ACTIVE"
      | "ON_HOLD"
      | "COMPLETED"
      | "CANCELLED";
   const projectManagerUserId = formData.get("projectManagerUserId")
      ? Number(formData.get("projectManagerUserId"))
      : null;
   const deliveryManagerUserId = formData.get("deliveryManagerUserId")
      ? Number(formData.get("deliveryManagerUserId"))
      : null;
   const hopUserId = formData.get("hopUserId") ? Number(formData.get("hopUserId")) : null;
   const unitField = formData.get("unitId");
   const startDate = formData.get("startDate") ? new Date(String(formData.get("startDate"))) : null;
   const expectedEndDate = formData.get("expectedEndDate")
      ? new Date(String(formData.get("expectedEndDate")))
      : null;
   const actualEndDate = formData.get("actualEndDate")
      ? new Date(String(formData.get("actualEndDate")))
      : null;

   if (!name) fail("Project name is required.", back);

   await runOrFail(back, () => updateProject(
      projectId,
      {
         name,
         clientName,
         description,
         status,
         projectManagerUserId,
         deliveryManagerUserId,
         hopUserId,
         ...(formData.has("departmentsPresent") ? { departmentIds: formData.getAll("departmentIds").map(Number) } : {}),
         ...(unitField !== null ? { unitId: unitField === "" ? null : Number(unitField) } : {}),
         startDate,
         expectedEndDate,
         actualEndDate,
      },
      user.id,
   ));


   revalidatePath("/admin/departments");
   revalidatePath("/admin/projects");
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(withFlag(back, "saved"));
}

export async function createTeamAction(formData: FormData) {
   const actor = await requireCapability("canManageProjectTeams");

   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   const name = String(formData.get("name") ?? "").trim();
   const teamLeadUserId = formData.get("teamLeadUserId") ? Number(formData.get("teamLeadUserId")) : null;
   const description = String(formData.get("description") ?? "").trim() || null;

   if (!projectId) fail("Project ID is required.", "/admin/projects");
   if (!name) fail("Team name is required.", back);

   await runOrFail(back, () => createTeam({ projectId, name, teamLeadUserId, description, actorId: actor.id, allocationPercentage: leadershipPercentage(formData.get("allocationPercentage")) }));

   revalidatePath(`/admin/projects/${projectId}`);
   redirect(withFlag(back, "teamSaved"));
}

export async function removeTeamLeadAction(formData: FormData) {
   const actor = await requireCapability("canManageProjectTeams");
   const teamId = Number(formData.get("teamId"));
   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   if (!teamId || !projectId) fail("Team is required.", "/admin/projects");
   await runOrFail(back, () => updateTeam(teamId, { active: false }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(withFlag(back, "teamSaved"));
}

export async function setDevelopmentManagerAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   const back = projectPath(formData, projectId);
   const developmentManagerUserId = Number(formData.get("developmentManagerUserId"));
   if (!projectId) fail("Project ID is required.", "/admin/projects");
   if (!developmentManagerUserId) fail("Choose a Development Manager.", back);
   await runOrFail(back, () => updateProject(projectId, { developmentManagerUserId, leadershipAllocationPercentages: { [developmentManagerUserId]: leadershipPercentage(formData.get("allocationPercentage")) } }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(withFlag(back, "saved"));
}

export async function setLeadershipAllocationAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   await runOrFail(`/admin/projects/${projectId}?tab=leadership`, () => setLeadershipAllocation(projectId, Number(formData.get("userId")), formData.get("allocationPercentage"), actor.id));
   revalidatePath("/resources");
   revalidatePath("/home");
   revalidatePath("/admin/departments");
   revalidatePath("/admin/projects");
   revalidatePath(`/admin/projects/${projectId}`);
   revalidatePath(`/resources/${Number(formData.get("userId"))}`);
   revalidatePath(`/resources/my-projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?tab=leadership&saved=1`);
}

export async function activateProjectAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   if (!projectId) fail("Project ID is required.", "/admin/projects");
   await runOrFail(`/admin/projects/${projectId}`, () => updateProject(projectId, { status: "ACTIVE" }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?saved=1`);
}
