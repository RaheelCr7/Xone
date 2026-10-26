import "server-only";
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
   const [departments, people, loads, totals] = await Promise.all([
      prisma.department.findMany({
         orderBy: { name: "asc" },
         include: {
            hod: { select: userRef },
            unit: { select: { id: true, name: true } },
            projects: { where: { active: true, project: { status: { notIn: ["COMPLETED", "CANCELLED"] } } }, select: { project: { select: { id: true, name: true, projectCode: true, status: true } } } },
         },
      }),
      prisma.user.findMany({ where: { isActive: true, isSuspended: false, departmentId: { not: null } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, departmentId: true } }),
      prisma.projectResourceAssignment.groupBy({
         by: ["userId"],
         where: { status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, startDate: { lte: now } },
         _sum: { allocationPercentage: true },
      }),
      prisma.user.groupBy({ by: ["departmentId"], _count: { _all: true } }),
   ]);
   const loadByUser = new Map(loads.map((row) => [row.userId, row._sum.allocationPercentage ?? 0]));
   const totalByDepartment = new Map(totals.map((row) => [row.departmentId, row._count._all]));
   return { departments, people, loadByUser, totalByDepartment };
}

function summarize(base: Awaited<ReturnType<typeof load>>): (DepartmentOverview & { members: { id: number; fullName: string; jobTitle: string | null }[]; projectList: { id: number; name: string; projectCode: string; status: string }[] })[] {
   return base.departments.map((department) => {
      const members = base.people.filter((p) => p.departmentId === department.id);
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
         projects: department.projects.length,
         allocatedPercent: members.length === 0 ? 0 : Math.round(loadSum / members.length),
         members: members.map((m) => ({ id: m.id, fullName: m.fullName, jobTitle: m.jobTitle })),
         projectList: department.projects.map((p) => p.project),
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
   const base = await load();
   const found = summarize(base).find((d) => d.id === id);
   if (!found) return null;
   return { ...found, candidates: base.people.map((p) => ({ id: p.id, fullName: p.fullName })) };
}
