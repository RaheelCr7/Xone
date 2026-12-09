import type { EffectiveAssignment } from "./resourceAllocationMath";
import { isAssignmentEffective } from "./resourceAllocationMath";

export type SharedAssignment = EffectiveAssignment & { id: number; userId: number; projectId: number };

/** Shares follow distinct projects at an instant, including leadership. Leave keeps the booking. */
export function automaticShare(row: Pick<SharedAssignment, "id" | "userId" | "projectId">, all: SharedAssignment[], at: Date): number {
   const active = all.filter(a => a.userId === row.userId && isAssignmentEffective(a, at));
   const projects = [...new Set(active.map(a => a.projectId))].sort((a, b) => a - b);
   const index = projects.indexOf(row.projectId);
   if (index < 0) return 0;
   // Distribute rounding pennies deterministically so 3 projects total exactly 100%.
   const base = Math.floor(10000 / projects.length);
   const projectPoints = base + (index < 10000 % projects.length ? 1 : 0);
   const sameProject = active.filter(a => a.projectId === row.projectId).sort((a, b) => a.id - b.id);
   const rowIndex = sameProject.findIndex(a => a.id === row.id);
   return (Math.floor(projectPoints / sameProject.length) + (rowIndex < projectPoints % sameProject.length ? 1 : 0)) / 100;
}

/** Preview future bookings at their start; historical rows at their last effective instant. */
export function shareDate(row: EffectiveAssignment, now = new Date()): Date {
   if (row.startDate > now) return row.startDate;
   const end = Math.min(row.actualReleaseDate?.getTime() ?? Infinity, row.plannedReleaseDate?.getTime() ?? Infinity);
   return end <= now.getTime() ? new Date(end - 1) : now;
}
