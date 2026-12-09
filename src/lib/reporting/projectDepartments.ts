import { DomainError } from "@/lib/errors";
/**
 * Project <-> Department membership (ProjectDepartment). A Project may involve multiple
 * Departments (Development, PMO, and any number of Shared Functions); this module manages which
 * ones currently participate. It never touches a Department's identity, HOD, or any User --
 * adding/removing a row here only changes whether that department's work is considered "on" this
 * project. Removing a Department from a Project never changes that Department's HOD (section 10).
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";

export class ProjectDepartmentError extends DomainError {
   constructor(message: string) { super(message, "PROJECT_DEPARTMENT"); }
}

export async function addProjectDepartment(projectId: number, departmentId: number, actorId: number | null): Promise<void> {
   const [project, department] = await Promise.all([
      prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true } }),
      prisma.department.findUnique({ where: { id: departmentId }, select: { id: true, name: true } }),
   ]);
   if (!project) throw new ProjectDepartmentError("Project not found.");
   if (!department) throw new ProjectDepartmentError("Department not found.");

   await prisma.$transaction(async (tx) => {
      await tx.projectDepartment.upsert({
         where: { projectId_departmentId: { projectId, departmentId } },
         create: { projectId, departmentId, active: true },
         update: { active: true },
      });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId, action: "PROJECT_DEPARTMENT_ADDED",
         details: `Department "${department.name}" (#${departmentId}) added to project "${project.name}" (#${projectId}).`,
      });
   });
}

/**
 * Removes (deactivates) a Department's participation in a Project. Blocked when the project still
 * has someone occupying that department's project-level positions (Development Manager for
 * DEVELOPMENT, Project Manager/HOP for PMO) or when any of the project's currently-open
 * assignments belong to a person whose home department is the one being removed -- removing the
 * association while active work depends on it would silently orphan their functional reporting.
 */
export async function removeProjectDepartment(projectId: number, departmentId: number, actorId: number | null): Promise<void> {
   const [project, department] = await Promise.all([
      prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, developmentManagerUserId: true, projectManagerUserId: true, hopUserId: true } }),
      prisma.department.findUnique({ where: { id: departmentId }, select: { id: true, name: true, kind: true } }),
   ]);
   if (!project) throw new ProjectDepartmentError("Project not found.");
   if (!department) throw new ProjectDepartmentError("Department not found.");

   if (department.kind === "DEVELOPMENT" && project.developmentManagerUserId != null) {
      throw new ProjectDepartmentError("This project still has a Development Manager. Remove the Development Manager before removing the Development department.");
   }
   if (department.kind === "PMO" && (project.projectManagerUserId != null || project.hopUserId != null)) {
      throw new ProjectDepartmentError("This project still has a Project Manager or Head of Program. Remove them before removing the PMO department.");
   }
   const activeAssignmentFromDepartment = await prisma.projectResourceAssignment.findFirst({
      where: { projectId, status: { not: "CANCELLED" }, actualReleaseDate: null, user: { departmentId } },
      select: { id: true },
   });
   if (activeAssignmentFromDepartment) {
      throw new ProjectDepartmentError(`This project has an open assignment for someone in "${department.name}". Release or reassign them before removing this department.`);
   }

   await prisma.$transaction(async (tx) => {
      await tx.projectDepartment.updateMany({ where: { projectId, departmentId }, data: { active: false } });
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId, action: "PROJECT_DEPARTMENT_REMOVED",
         details: `Department "${department.name}" (#${departmentId}) removed from project "${project.name}" (#${projectId}). The department's HOD is unchanged.`,
      });
   });
}

interface ProjectDepartmentRow {
   id: number;
   departmentId: number;
   name: string;
   kind: "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION" | null;
   hodId: number | null;
   hodName: string | null;
}

async function listProjectDepartments(projectId: number): Promise<ProjectDepartmentRow[]> {
   const rows = await prisma.projectDepartment.findMany({
      where: { projectId, active: true },
      select: { departmentId: true, department: { select: { id: true, name: true, kind: true, hodId: true, hod: { select: { fullName: true } } } } },
      orderBy: { department: { name: "asc" } },
   });
   return rows.map((row) => ({
      id: row.departmentId, departmentId: row.departmentId, name: row.department.name, kind: row.department.kind,
      hodId: row.department.hodId, hodName: row.department.hod?.fullName ?? null,
   }));
}

export interface ProjectDepartmentHeadRow extends ProjectDepartmentRow {
   peopleOnProject: number;
}

/** Show the current heads of the project's linked departments, not every assignee's home department.
 * Legacy projects without links use their development manager's department. */
export async function getProjectDepartmentHeads(projectId: number): Promise<ProjectDepartmentHeadRow[]> {
   const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
         developmentManagerUserId: true, projectManagerUserId: true, hopUserId: true,
         developmentManager: { select: { departmentId: true } },
         teams: { where: { active: true }, select: { teamLeadUserId: true } },
         assignments: { where: { status: { in: ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] } }, select: { userId: true } },
      },
   });
   if (!project) return [];

   const personIds = new Set<number>();
   for (const id of [project.developmentManagerUserId, project.projectManagerUserId, project.hopUserId]) if (id != null) personIds.add(id);
   for (const team of project.teams) if (team.teamLeadUserId != null) personIds.add(team.teamLeadUserId);
   for (const assignment of project.assignments) personIds.add(assignment.userId);

   const [people, linked] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: [...personIds] }, departmentId: { not: null } }, select: { departmentId: true } }),
      listProjectDepartments(projectId),
   ]);

   const counts = new Map<number, number>();
   for (const person of people) counts.set(person.departmentId!, (counts.get(person.departmentId!) ?? 0) + 1);

   const departmentIds = new Set<number>(linked.length
      ? linked.map((row) => row.departmentId)
      : project.developmentManager?.departmentId != null ? [project.developmentManager.departmentId] : []);
   if (departmentIds.size === 0) return [];

   const departments = await prisma.department.findMany({
      where: { id: { in: [...departmentIds] }, active: true },
      select: { id: true, name: true, kind: true, hodId: true, hod: { select: { fullName: true } } },
      orderBy: { name: "asc" },
   });
   return departments.map((department) => ({
      id: department.id, departmentId: department.id, name: department.name, kind: department.kind,
      hodId: department.hodId, hodName: department.hod?.fullName ?? null,
      peopleOnProject: counts.get(department.id) ?? 0,
   }));
}

/** Department choices for project setup; the project link does not change anyone's home department. */
export async function listProjectDepartmentOptions() {
   return prisma.department.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/** Save explicit project membership in the same transaction as project details. */
export async function syncProjectDepartments(tx: import("@/generated/prisma/client").Prisma.TransactionClient, projectId: number, requested: number[], actorId: number | null) {
   const ids = [...new Set(requested)];
   if (!ids.length) throw new ProjectDepartmentError("Choose at least one department for the project.");
   if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new ProjectDepartmentError("Choose valid departments.");
   const departments = await tx.department.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } });
   if (departments.length !== ids.length) throw new ProjectDepartmentError("Choose active, existing departments.");
   const before = await tx.projectDepartment.findMany({ where: { projectId, active: true }, select: { departmentId: true } });
   const removed = before.map(row => row.departmentId).filter(id => !ids.includes(id));
   if (removed.length) {
      const project = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { developmentManagerUserId: true, projectManagerUserId: true, hopUserId: true } });
      for (const departmentId of removed) {
         const department = await tx.department.findUniqueOrThrow({ where: { id: departmentId }, select: { name: true, kind: true } });
         if ((department.kind === "DEVELOPMENT" && project.developmentManagerUserId != null) || (department.kind === "PMO" && (project.projectManagerUserId != null || project.hopUserId != null))) throw new ProjectDepartmentError(`Keep ${department.name} linked while its project leadership is assigned.`);
         const now = new Date();
         const assignment = await tx.projectResourceAssignment.findFirst({ where: { projectId, user: { departmentId }, status: { in: ["PLANNED", "ACTIVE", "RELEASE_SCHEDULED"] }, AND: [{ OR: [{ actualReleaseDate: null }, { actualReleaseDate: { gt: now } }] }, { OR: [{ plannedReleaseDate: null }, { plannedReleaseDate: { gt: now } }] }] }, select: { id: true } });
         if (assignment) throw new ProjectDepartmentError(`This project still has people assigned from ${department.name}. Release or reassign them before removing the department.`);
      }
   }
   for (const departmentId of ids) await tx.projectDepartment.upsert({ where: { projectId_departmentId: { projectId, departmentId } }, create: { projectId, departmentId, active: true }, update: { active: true } });
   if (removed.length) await tx.projectDepartment.updateMany({ where: { projectId, departmentId: { in: removed } }, data: { active: false } });
   const oldIds = before.map(row => row.departmentId).sort((a, b) => a - b);
   if (JSON.stringify(oldIds) !== JSON.stringify([...ids].sort((a, b) => a - b))) await writeOperationalAudit(tx, { category: "ADMIN", actorId, action: "PROJECT_DEPARTMENTS_UPDATED", details: JSON.stringify({ projectId, before: oldIds, after: ids }) });
}
