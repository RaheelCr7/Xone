import "server-only";
import { userRef } from "@/lib/selects";
import { prisma } from "@/lib/prisma";
import { buildUnitStats, unitSplitsFor, type UnitStats } from "@/lib/unitsCore";
import { requiresProject } from "@/lib/projectRequirement";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";

export interface UnitSummary extends UnitStats {
   id: number;
   name: string;
   tone: string;
   sortOrder: number;
   head: { id: number; fullName: string } | null;
}

async function loadBase(now = new Date()) {
   const [units, departments, projects, people, assignments] = await Promise.all([
      prisma.unit.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { head: { select: userRef } } }),
      prisma.department.findMany({ where: { active: true }, select: { id: true, name: true, unitId: true } }),
      prisma.project.findMany({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, name: true, projectCode: true, unitId: true } }),
      prisma.user.findMany({ where: { isActive: true, isSuspended: false }, select: { id: true, fullName: true, departmentId: true } }),
      prisma.projectResourceAssignment.findMany({
         where: { status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, startDate: { lte: now }, user: { isActive: true, isSuspended: false } },
         select: { userId: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true },
      }),
   ]);
   const departmentUnit = new Map(departments.map((d) => [d.id, d.unitId] as const));
   const projectUnit = new Map(projects.map((p) => [p.id, p.unitId] as const));
   const live = assignments.filter((a) => projectUnit.has(a.projectId) && isAssignmentEffective(a, now)).map((a) => ({ userId: a.userId, projectId: a.projectId, allocation: a.allocationPercentage }));
   // Only units whose people are expected to be on a project report bench.
   const projectUnitIds = new Set(units.filter((u) => requiresProject(u.name)).map((u) => u.id));
   return { units, departments, projects, people, assignments: live, departmentUnit, projectUnit, projectUnitIds };
}

export async function getUnitsOverview(): Promise<UnitSummary[]> {
   const base = await loadBase();
   const stats = buildUnitStats({ unitIds: base.units.map((u) => u.id), departmentUnit: base.departmentUnit, projectUnit: base.projectUnit, people: base.people, assignments: base.assignments, projectUnitIds: base.projectUnitIds });
   return base.units.map((unit) => ({
      ...(stats.get(unit.id) as UnitStats),
      id: unit.id,
      name: unit.name,
      tone: unit.tone,
      sortOrder: unit.sortOrder,
      head: unit.head,
   }));
}

export interface UnitDetail {
   summary: UnitSummary;
   departments: { id: number; name: string; staff: number }[];
   projects: { id: number; name: string; projectCode: string; people: number; averageAllocation: number }[];
   shared: { id: number; fullName: string; splits: { unitName: string; allocation: number }[] }[];
   candidates: { id: number; fullName: string }[];
}

export async function getUnitDetail(unitId: number): Promise<UnitDetail | null> {
   const base = await loadBase();
   const unit = base.units.find((u) => u.id === unitId);
   if (!unit) return null;
   const stats = buildUnitStats({ unitIds: [unitId], departmentUnit: base.departmentUnit, projectUnit: base.projectUnit, people: base.people, assignments: base.assignments, projectUnitIds: base.projectUnitIds });
   const unitName = new Map(base.units.map((u) => [u.id, u.name] as const));

   const departments = base.departments
      .filter((d) => d.unitId === unitId)
      .map((d) => ({ id: d.id, name: d.name, staff: base.people.filter((p) => p.departmentId === d.id).length }))
      .sort((a, b) => a.name.localeCompare(b.name));

   const projects = base.projects
      .filter((p) => p.unitId === unitId)
      .map((p) => {
         const rows = base.assignments.filter((a) => a.projectId === p.id);
         const people = new Set(rows.map((r) => r.userId)).size;
         const total = rows.reduce((sum, r) => sum + r.allocation, 0);
         return { id: p.id, name: p.name, projectCode: p.projectCode, people, averageAllocation: people === 0 ? 0 : Math.round(total / people) };
      })
      .sort((a, b) => b.people - a.people);

   const memberIds = new Set(base.assignments.filter((a) => base.projectUnit.get(a.projectId) === unitId).map((a) => a.userId));
   const shared = base.people
      .filter((p) => memberIds.has(p.id))
      .map((p) => ({ person: p, splits: unitSplitsFor(p.id, base.projectUnit, base.assignments) }))
      .filter((row) => row.splits.length > 1)
      .map((row) => ({ id: row.person.id, fullName: row.person.fullName, splits: row.splits.map((s) => ({ unitName: unitName.get(s.unitId) ?? "Unit", allocation: s.allocation })) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

   return {
      summary: { ...(stats.get(unitId) as UnitStats), id: unit.id, name: unit.name, tone: unit.tone, sortOrder: unit.sortOrder, head: unit.head },
      departments,
      projects,
      shared,
      candidates: base.people.map((p) => ({ id: p.id, fullName: p.fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName)),
   };
}

export async function getDepartmentOptions(): Promise<{ id: number; name: string; unitId: number | null }[]> {
   return prisma.department.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, unitId: true } });
}

export async function getUnitOptions(): Promise<{ id: number; name: string; tone: string }[]> {
   return prisma.unit.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, tone: true } });
}
