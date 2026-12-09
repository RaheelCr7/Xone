import "server-only";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { projectReleaseBoundary } from "@/lib/resource/releaseDates";
import { projectMemberIds } from "@/lib/projectMembershipCore";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";

export type DepartmentKindValue = "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION";

export interface DepartmentOverview {
   id: number;
   name: string;
   kind: DepartmentKindValue | null;
   active: boolean;
   unitId: number | null;
   unitName: string | null;
   hod: { id: number; fullName: string } | null;
   staff: number;
   totalUsers: number;
   projects: number;
   allocatedPercent: number;
}

export const toneForKind = (kind: DepartmentKindValue | null): string => (kind === "DEVELOPMENT" ? "indigo" : kind === "PMO" ? "green" : kind === "SHARED_FUNCTION" ? "amber" : "gray");
export const KIND_LABEL: Record<DepartmentKindValue, string> = { DEVELOPMENT: "Development", PMO: "PMO", SHARED_FUNCTION: "Shared function" };

async function load(now = new Date()) {
   const [departments, people, liveProjects, totals] = await Promise.all([
      prisma.department.findMany({
         orderBy: { name: "asc" },
         include: {
            hod: { select: userRef },
            unit: { select: { id: true, name: true } },
            projects: { where: { active: true, project: { status: { notIn: ["COMPLETED", "CANCELLED"] } } }, select: { project: { select: { id: true, name: true, projectCode: true, status: true } } } },
         },
      }),
      prisma.user.findMany({ where: { isActive: true, isSuspended: false, departmentId: { not: null } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, departmentId: true } }),
      withAutomaticRelations(prisma.project.findMany({
         where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, orderBy: { name: "asc" },
         select: { id: true, name: true, projectCode: true, status: true, startDate: true, expectedEndDate: true, developmentManagerUserId: true, projectManagerUserId: true, deliveryManagerUserId: true, hopUserId: true,
            teams: { where: { active: true }, select: { teamLeadUserId: true } },
            assignments: { where: { status: { not: "CANCELLED" } }, select: { id: true, userId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true } },
         },
      }), now),
      prisma.user.groupBy({ by: ["departmentId"], _count: { _all: true } }),
   ]);
   const currentProjectMembers = new Map(liveProjects.map(project => {
      const ids = projectMemberIds(project, now);
      const end = projectReleaseBoundary(null, project.expectedEndDate);
      if ((project.startDate && project.startDate > now) || (end && end <= now)) ids.clear();
      else for (const id of ids) {
         const bookings = project.assignments.filter(row => row.userId === id);
         if (bookings.length && !bookings.some(row => isAssignmentEffective(row, now))) ids.delete(id);
      }
      return [project.id, ids];
   }));
   const loadByUser = new Map([...currentProjectMembers.values()].flatMap(ids => [...ids].map(id => [id, 100] as const)));
   const projectMembers = new Map(liveProjects.map(project => {
      const ids = new Set(currentProjectMembers.get(project.id));
      const end = projectReleaseBoundary(null, project.expectedEndDate);
      if (project.startDate && project.startDate > now && (!end || end > project.startDate)) {
         for (const id of projectMemberIds(project, project.startDate)) if (!project.assignments.some(booking => booking.userId === id)) ids.add(id);
      }
      for (const booking of project.assignments) if (booking.startDate > now && isAssignmentEffective(booking, booking.startDate)) ids.add(booking.userId);
      return [project.id, ids];
   }));
   const totalByDepartment = new Map(totals.map((row) => [row.departmentId, row._count._all]));
   return { departments, people, liveProjects, projectMembers, currentProjectMembers, loadByUser, totalByDepartment };
}

function summarize(base: Awaited<ReturnType<typeof load>>) {
   return base.departments.map((department) => {
      const members = base.people.filter((p) => p.departmentId === department.id);
      const linkedIds = new Set(department.projects.map(row => row.project.id));
      const projectList = base.liveProjects.filter(project => linkedIds.has(project.id) || members.some(person => base.projectMembers.get(project.id)?.has(person.id))).map(project => ({
         id: project.id, name: project.name, projectCode: project.projectCode, status: project.status,
         totalPeople: base.projectMembers.get(project.id)?.size ?? 0,
         departmentPeople: members.filter(person => base.projectMembers.get(project.id)?.has(person.id)).length,
      }));
      const loadSum = members.reduce((sum, p) => sum + (base.loadByUser.get(p.id) ?? 0), 0);
      return {
         id: department.id,
         name: department.name,
         kind: department.kind,
         active: department.active,
         unitId: department.unitId,
         unitName: department.unit?.name ?? null,
         hod: department.hod,
         staff: members.length,
         totalUsers: base.totalByDepartment.get(department.id) ?? 0,
         projects: projectList.length,
         allocatedPeople: members.filter(person => base.loadByUser.has(person.id)).length,
         freePeople: members.filter(person => !base.loadByUser.has(person.id)).length,
         allocatedPercent: members.length === 0 ? 0 : Math.round(loadSum / members.length),
         members: members.map((m) => ({ id: m.id, fullName: m.fullName, jobTitle: m.jobTitle, currentProjectCount: [...base.currentProjectMembers.values()].filter(ids => ids.has(m.id)).length, projects: projectList.filter(project => base.projectMembers.get(project.id)?.has(m.id)).map(project => ({ id: project.id, name: project.name, current: base.currentProjectMembers.get(project.id)?.has(m.id) ?? false })) })),
         projectList,
      };
   });
}

export async function getDepartmentsOverview(): Promise<DepartmentOverview[]> {
   return summarize(await load()).map((d) => ({
      id: d.id, name: d.name, kind: d.kind, active: d.active, unitId: d.unitId, unitName: d.unitName,
      hod: d.hod, staff: d.staff, totalUsers: d.totalUsers, projects: d.projects, allocatedPercent: d.allocatedPercent,
   }));
}

export async function getDepartmentDetail(id: number) {
   const [base, candidates] = await Promise.all([load(), prisma.user.findMany({ where: { isActive: true, isSuspended: false }, select: userRef, orderBy: { fullName: "asc" } })]);
   const found = summarize(base).find((d) => d.id === id);
   if (!found) return null;
   return { ...found, candidates };
}
