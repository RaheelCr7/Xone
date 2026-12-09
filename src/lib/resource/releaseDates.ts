import type { EffectiveAssignment } from "./resourceAllocationMath";
import { isAssignmentEffective } from "./resourceAllocationMath";

/** Project end is inclusive; allocation intervals end on the first free day. */
export function projectReleaseBoundary(release: Date | null, projectEnd: Date | null): Date | null {
   const limit = projectEnd ? new Date(projectEnd.getTime() + 86_400_000) : null;
   return release && limit ? new Date(Math.min(release.getTime(), limit.getTime())) : release ?? limit;
}

/** A person is fully available only after their final current or future commitment ends. */
export function latestReleaseBoundary(assignments: EffectiveAssignment[], now = new Date()): Date | null {
   const open = assignments.filter(row => isAssignmentEffective(row, row.startDate > now ? row.startDate : now));
   if (!open.length) return null;
   let latest = 0;
   for (const row of open) {
      const end = Math.min(row.plannedReleaseDate?.getTime() ?? Infinity, row.actualReleaseDate?.getTime() ?? Infinity);
      if (!Number.isFinite(end)) return null;
      latest = Math.max(latest, end);
   }
   return new Date(latest);
}

/** Date shown as release; the following first-free day is displayed separately as availability. */
export function releaseDateForDisplay(release: Date | null, projectEnd?: Date | null): Date | null {
   return release && projectEnd && release > projectEnd ? projectEnd : release;
}

export function isReleaseAfterProjectEnd(release: Date | null | undefined, projectEnd: Date | null | undefined): boolean {
   return !!(release && projectEnd && release.getTime() >= projectEnd.getTime() + 86_400_000);
}
