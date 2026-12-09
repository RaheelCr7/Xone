// Pure allocation math — deliberately free of "server-only"/Prisma imports so it
// can be unit tested directly (see resourceAllocationMath.test.ts) without needing
// to mock the database or a server-component-only context.

export type UtilizationStatus = "BENCH" | "PARTIALLY_AVAILABLE" | "FULLY_ALLOCATED" | "OVERALLOCATED";

export interface EffectiveAssignment {
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
}

/**
 * An assignment counts toward utilization on the effective date when:
 * - startDate <= effective date
 * - status is not CANCELLED or RELEASED
 * - actualReleaseDate is null OR actualReleaseDate > effective date
 * - plannedReleaseDate is null OR plannedReleaseDate >= effective date
 *
 * plannedReleaseDate is the first date the allocation is NO LONGER effective.
 * e.g. plannedReleaseDate = Oct 15 means active on Oct 14, inactive on Oct 15.
 */
export function isAssignmentEffective(
   assignment: EffectiveAssignment,
   effectiveDate: Date,
): boolean {
   if (assignment.status === "CANCELLED") {
      return false;
   }

   // RELEASED is a lifecycle state, not a historical deletion. A released
   // assignment remains effective until its actual release boundary.
   if (assignment.status === "RELEASED" && !assignment.actualReleaseDate) return false;

   const effectiveTime = effectiveDate.getTime();

   if (assignment.startDate.getTime() > effectiveTime) {
      return false;
   }

   if (assignment.actualReleaseDate && assignment.actualReleaseDate.getTime() <= effectiveTime) {
      return false;
   }

   if (assignment.plannedReleaseDate && assignment.plannedReleaseDate.getTime() <= effectiveTime) {
      return false;
   }

   return true;
}

function filterEffectiveAssignments(
   assignments: EffectiveAssignment[],
   effectiveDate: Date = new Date(),
): EffectiveAssignment[] {
   return assignments.filter((a) => isAssignmentEffective(a, effectiveDate));
}

export function computeTotalAllocation(
   assignments: EffectiveAssignment[],
   effectiveDate: Date = new Date(),
): number {
   return filterEffectiveAssignments(assignments, effectiveDate).reduce(
      (sum, a) => sum + a.allocationPercentage,
      0,
   );
}

export interface IntervalCapacityResult {
   maximumResultingAllocation: number;
   conflictBoundaries: Date[];
   conflictingAssignmentIds: number[];
   isOverallocated: boolean;
}

/** Computes capacity at every event that can change it inside [start, end). */
export function assessIntervalCapacity(
   assignments: (EffectiveAssignment & { id?: number })[],
   proposed: { allocationPercentage: number; startDate: Date; plannedReleaseDate?: Date | null; actualReleaseDate?: Date | null; status?: string },
): IntervalCapacityResult {
   if (Number.isNaN(proposed.startDate.getTime())
      || (proposed.plannedReleaseDate && (Number.isNaN(proposed.plannedReleaseDate.getTime()) || proposed.plannedReleaseDate <= proposed.startDate))
      || (proposed.actualReleaseDate && Number.isNaN(proposed.actualReleaseDate.getTime()))) {
      throw new Error("Invalid proposed assignment interval.");
   }
   if (proposed.status === "CANCELLED" || (proposed.status === "RELEASED" && !proposed.actualReleaseDate)) {
      return { maximumResultingAllocation: 0, conflictBoundaries: [], conflictingAssignmentIds: [], isOverallocated: false };
   }
   const end = Math.min(proposed.plannedReleaseDate?.getTime() ?? Infinity, proposed.actualReleaseDate?.getTime() ?? Infinity);
   const boundaries = new Set<number>([proposed.startDate.getTime()]);
   for (const assignment of assignments) {
      for (const date of [assignment.startDate, assignment.plannedReleaseDate, assignment.actualReleaseDate]) {
         if (!date) continue;
         const time = date.getTime();
         if (time > proposed.startDate.getTime() && time < end) boundaries.add(time);
      }
   }
   let maximumResultingAllocation = 0;
   const conflictBoundaries: Date[] = [];
   const conflictingAssignmentIds = new Set<number>();
   for (const time of [...boundaries].sort((a, b) => a - b)) {
      const instant = new Date(time);
      if (!isAssignmentEffective({
         allocationPercentage: proposed.allocationPercentage,
         startDate: proposed.startDate,
         plannedReleaseDate: proposed.plannedReleaseDate ?? null,
         actualReleaseDate: proposed.actualReleaseDate ?? null,
         status: proposed.status ?? "ACTIVE",
      }, instant)) continue;
      const active = assignments.filter((assignment) => isAssignmentEffective(assignment, instant));
      const resulting = proposed.allocationPercentage + active.reduce((sum, assignment) => sum + assignment.allocationPercentage, 0);
      maximumResultingAllocation = Math.max(maximumResultingAllocation, resulting);
      if (resulting > 100) {
         conflictBoundaries.push(new Date(time));
         for (const assignment of active) if (assignment.id !== undefined) conflictingAssignmentIds.add(assignment.id);
      }
   }
   return {
      maximumResultingAllocation,
      conflictBoundaries,
      conflictingAssignmentIds: [...conflictingAssignmentIds],
      isOverallocated: conflictBoundaries.length > 0,
   };
}

export function deriveUtilizationStatus(totalAllocation: number): UtilizationStatus {
   if (totalAllocation <= 0) return "BENCH";
   if (totalAllocation < 100) return "PARTIALLY_AVAILABLE";
   if (totalAllocation === 100) return "FULLY_ALLOCATED";
   return "OVERALLOCATED";
}

export function computeAvailableCapacity(totalAllocation: number): number {
   return Math.max(0, 100 - totalAllocation);
}

export interface AllocationSummary {
   totalAllocation: number;
   availableCapacity: number;
   utilizationStatus: UtilizationStatus;
}

export function getAllocationSummary(
   assignments: EffectiveAssignment[],
   effectiveDate: Date = new Date(),
): AllocationSummary {
   const totalAllocation = computeTotalAllocation(assignments, effectiveDate);
   return {
      totalAllocation,
      availableCapacity: computeAvailableCapacity(totalAllocation),
      utilizationStatus: deriveUtilizationStatus(totalAllocation),
   };
}

export const UTILIZATION_LABEL: Record<UtilizationStatus, string> = {
   BENCH: "Bench",
   PARTIALLY_AVAILABLE: "Partially Available",
   FULLY_ALLOCATED: "Fully Allocated",
   OVERALLOCATED: "Overallocated",
};

/** Automatic sharing reserves the person once, regardless of the number of projects. */
export function computeAutomaticTotalAllocation(assignments: EffectiveAssignment[], effectiveDate: Date = new Date()): number {
   return assignments.some(a => isAssignmentEffective(a, effectiveDate)) ? 100 : 0;
}

/** Membership changes rebalance shares; overlapping projects cannot consume more than one person. */
export function assessAutomaticIntervalCapacity(
   assignments: (EffectiveAssignment & { id?: number })[],
   proposed: Parameters<typeof assessIntervalCapacity>[1],
): IntervalCapacityResult {
   const validated = assessIntervalCapacity(assignments, { ...proposed, allocationPercentage: 100 });
   return { maximumResultingAllocation: validated.maximumResultingAllocation ? 100 : 0, conflictBoundaries: [], conflictingAssignmentIds: [], isOverallocated: false };
}
