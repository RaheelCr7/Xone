"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireCapability, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createProject, updateProject } from "@/lib/resourceProjects";
import { createTeam, updateTeam } from "@/lib/resourceTeams";
import { LeadershipRuleError } from "@/lib/projectLeadershipRules";
import { ResourceCommandError } from "@/lib/resourceAssignments";
import { addProjectDepartment, removeProjectDepartment, ProjectDepartmentError } from "@/lib/reporting/projectDepartments";

function fail(message: string, path: string): never {
   redirect(`${path}?error=${encodeURIComponent(message)}`);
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
   const projectManagerUserId = formData.get("projectManagerUserId") ? Number(formData.get("projectManagerUserId")) : null;
   const hopUserId = formData.get("hopUserId") ? Number(formData.get("hopUserId")) : null;
   await runOrFail(`/admin/projects/${projectId}`, () => updateProject(projectId, { projectManagerUserId, hopUserId }, user.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?saved=1`);
}

export async function addProjectDepartmentAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   const departmentId = Number(formData.get("departmentId"));
   if (!departmentId) fail("Choose a department to add.", `/admin/projects/${projectId}`);
   await runOrFail(`/admin/projects/${projectId}`, () => addProjectDepartment(projectId, departmentId, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}`);
}

export async function removeProjectDepartmentAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   const departmentId = Number(formData.get("departmentId"));
   await runOrFail(`/admin/projects/${projectId}`, () => removeProjectDepartment(projectId, departmentId, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}`);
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

   if (!projectCode) fail("Project code is required.", "/admin/projects");
   if (!name) fail("Project name is required.", "/admin/projects");

   const existing = await prisma.project.findUnique({ where: { projectCode } });
   if (existing) fail("Project code already exists.", "/admin/projects");

   const project = await runOrFail("/admin/projects/new", () => createProject({
      projectCode,
      name,
      clientName,
      description,
      projectManagerUserId,
      deliveryManagerUserId,
      developmentManagerUserId,
      initialTeamLeadUserIds,
      startDate,
      expectedEndDate,
      createdBy: user.id,
   }));


   revalidatePath("/admin/projects");
   redirect(`/admin/projects/${project.id}?saved=1`);
}

export async function updateProjectAction(formData: FormData) {
   const user = await requireCapability("canEditProjects");

   const projectId = Number(formData.get("projectId"));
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
   const startDate = formData.get("startDate") ? new Date(String(formData.get("startDate"))) : null;
   const expectedEndDate = formData.get("expectedEndDate")
      ? new Date(String(formData.get("expectedEndDate")))
      : null;
   const actualEndDate = formData.get("actualEndDate")
      ? new Date(String(formData.get("actualEndDate")))
      : null;

   if (!name) fail("Project name is required.", `/admin/projects/${projectId}`);

   await runOrFail(`/admin/projects/${projectId}`, () => updateProject(
      projectId,
      {
         name,
         clientName,
         description,
         status,
         projectManagerUserId,
         deliveryManagerUserId,
         hopUserId,
         startDate,
         expectedEndDate,
         actualEndDate,
      },
      user.id,
   ));


   revalidatePath("/admin/projects");
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?saved=1`);
}

export async function createTeamAction(formData: FormData) {
   const actor = await requireCapability("canManageProjectTeams");

   const projectId = Number(formData.get("projectId"));
   const name = String(formData.get("name") ?? "").trim();
   const teamLeadUserId = formData.get("teamLeadUserId") ? Number(formData.get("teamLeadUserId")) : null;
   const description = String(formData.get("description") ?? "").trim() || null;

   if (!projectId) fail("Project ID is required.", "/admin/projects");
   if (!name) fail("Team name is required.", `/admin/projects/${projectId}`);

   await runOrFail(`/admin/projects/${projectId}`, () => createTeam({ projectId, name, teamLeadUserId, description, actorId: actor.id }));

   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?teamSaved=1`);
}

export async function updateTeamAction(formData: FormData) {
   const actor = await requireCapability("canManageProjectTeams");

   const teamId = Number(formData.get("teamId"));
   const projectId = Number(formData.get("projectId"));
   const name = String(formData.get("name") ?? "").trim();
   const teamLeadUserId = formData.get("teamLeadUserId") ? Number(formData.get("teamLeadUserId")) : null;
   const description = String(formData.get("description") ?? "").trim() || null;

   if (!teamId) fail("Team ID is required.", `/admin/projects/${projectId}`);

   await runOrFail(`/admin/projects/${projectId}`, () => updateTeam(teamId, { name, teamLeadUserId, description }, actor.id));

   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?teamSaved=1`);
}

export async function removeTeamLeadAction(formData: FormData) {
   const actor = await requireCapability("canManageProjectTeams");
   const teamId = Number(formData.get("teamId"));
   const projectId = Number(formData.get("projectId"));
   if (!teamId || !projectId) fail("Team is required.", "/admin/projects");
   await runOrFail(`/admin/projects/${projectId}`, () => updateTeam(teamId, { active: false }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?teamSaved=1`);
}

export async function setDevelopmentManagerAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   const developmentManagerUserId = Number(formData.get("developmentManagerUserId"));
   if (!projectId) fail("Project ID is required.", "/admin/projects");
   if (!developmentManagerUserId) fail("Choose a Development Manager.", `/admin/projects/${projectId}`);
   await runOrFail(`/admin/projects/${projectId}`, () => updateProject(projectId, { developmentManagerUserId }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?saved=1`);
}

export async function activateProjectAction(formData: FormData) {
   const actor = await requireCapability("canEditProjects");
   const projectId = Number(formData.get("projectId"));
   if (!projectId) fail("Project ID is required.", "/admin/projects");
   await runOrFail(`/admin/projects/${projectId}`, () => updateProject(projectId, { status: "ACTIVE" }, actor.id));
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`/admin/projects/${projectId}?saved=1`);
}

export async function canManageTeam(teamId: number): Promise<boolean> {
   const user = await requireUser();
   if (isSuperAdmin(user)) return true;
   if (hasCapability(user, "canManageProjectTeams")) return true;

   const team = await prisma.projectTeam.findUnique({
      where: { id: teamId },
      select: { teamLeadUserId: true },
   });
   return team?.teamLeadUserId === user.id;
}
