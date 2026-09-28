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

export class ProjectDepartmentError extends Error {}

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

export interface ProjectDepartmentRow {
   id: number;
   departmentId: number;
   name: string;
   kind: "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION" | null;
   hodId: number | null;
   hodName: string | null;
}

export async function listProjectDepartments(projectId: number): Promise<ProjectDepartmentRow[]> {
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
