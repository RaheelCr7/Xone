// Interval-aware capacity math — pure functions, no server-only/Prisma.
// Determines resource capacity across a requested date range.
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";

export interface CapacityAssignment {
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
}

export interface OverlapResult {
   hasOverlap: boolean;
   overlapStart: Date;
   overlapEnd: Date;
}

export function getOverlap(
   aStart: Date,
   aEnd: Date,
   bStart: Date,
   bEnd: Date,
): OverlapResult | null {
   const start = aStart > bStart ? aStart : bStart;
   const end = aEnd < bEnd ? aEnd : bEnd;
   if (start <= end) {
      return { hasOverlap: true, overlapStart: start, overlapEnd: end };
   }
   return null;
}

function isAssignmentActiveOnDate(
   allocation: CapacityAssignment,
   date: Date,
): boolean {
   return isAssignmentEffective(allocation, date);
}

function getAssignmentEffectiveRange(
   allocation: CapacityAssignment,
): { start: Date; end: Date } | null {
   if (allocation.status === "CANCELLED" || (allocation.status === "RELEASED" && !allocation.actualReleaseDate)) {
      return null;
   }
   const start = allocation.startDate;
   const end = allocation.actualReleaseDate
      ? new Date(allocation.actualReleaseDate.getTime() - 1)
      : allocation.plannedReleaseDate
        ? new Date(allocation.plannedReleaseDate.getTime() - 1)
        : new Date("2099-12-31");
   if (start > end) return null;
   return { start, end };
}

export interface CapacityTimeline {
   date: Date;
   totalAllocation: number;
}

/**
 * Computes the peak allocation within a requested range by sampling
 * all "event points" (assignment start/end dates) within the range.
 */
export function getPeakAllocationInRange(
   assignments: CapacityAssignment[],
   rangeStart: Date,
   rangeEnd: Date,
): number {
   const activeAssignments = assignments
      .map((a) => ({ assignment: a, range: getAssignmentEffectiveRange(a) }))
      .filter((x): x is { assignment: CapacityAssignment; range: { start: Date; end: Date } } =>
         x.range !== null && getOverlap(x.range.start, x.range.end, rangeStart, rangeEnd) !== null,
      );

   if (activeAssignments.length === 0) return 0;

   const eventDates = new Set<number>();
   eventDates.add(rangeStart.getTime());
   for (const { range } of activeAssignments) {
      if (range.start >= rangeStart && range.start <= rangeEnd) {
         eventDates.add(range.start.getTime());
      }
      const dayAfterEnd = new Date(range.end);
      dayAfterEnd.setDate(dayAfterEnd.getDate() + 1);
      if (dayAfterEnd >= rangeStart && dayAfterEnd <= rangeEnd) {
         eventDates.add(dayAfterEnd.getTime());
      }
   }

   let peak = 0;
   for (const time of eventDates) {
      const date = new Date(time);
      let total = 0;
      for (const { assignment } of activeAssignments) {
         if (isAssignmentActiveOnDate(assignment, date)) {
            total += assignment.allocationPercentage;
         }
      }
      if (total > peak) peak = total;
   }

   return peak;
}

export interface CapacityResult {
   peakAllocation: number;
   minimumAvailableCapacity: number;
   hasConflict: boolean;
   conflictingAssignments: CapacityAssignment[];
}

export function getResourceCapacity(
   assignments: CapacityAssignment[],
   rangeStart: Date,
   rangeEnd: Date,
): CapacityResult {
   const peak = getPeakAllocationInRange(assignments, rangeStart, rangeEnd);
   const minimumAvailableCapacity = Math.max(0, 100 - peak);
   const hasConflict = peak > 100;

   const conflictingAssignments = assignments.filter((a) => {
      const range = getAssignmentEffectiveRange(a);
      if (!range) return false;
      const overlap = getOverlap(range.start, range.end, rangeStart, rangeEnd);
      if (!overlap) return false;
      return a.allocationPercentage > 0;
   });

   return { peakAllocation: peak, minimumAvailableCapacity, hasConflict, conflictingAssignments };
}

export type CandidateSuitability = "AVAILABLE_NOW" | "PARTIALLY_AVAILABLE" | "AVAILABLE_SOON" | "CONFLICT";

export interface CandidateAssessment {
   suitability: CandidateSuitability;
   availableCapacity: number;
   peakAllocation: number;
   availableFromDate: Date | null;
   conflictDetails: string[];
}

const SOON_THRESHOLD_DAYS = 14;

export function assessCandidate(
   assignments: CapacityAssignment[],
   rangeStart: Date,
   rangeEnd: Date,
   requestedAllocation: number,
): CandidateAssessment {
   const capacity = getResourceCapacity(assignments, rangeStart, rangeEnd);

   if (capacity.peakAllocation + requestedAllocation <= 100) {
      return {
         suitability: "AVAILABLE_NOW",
         availableCapacity: 100 - capacity.peakAllocation,
         peakAllocation: capacity.peakAllocation,
         availableFromDate: rangeStart,
         conflictDetails: [],
      };
   }

   const earliestAvailability = findEarliestAvailability(assignments, rangeStart, rangeEnd, requestedAllocation);

   if (earliestAvailability) {
      const daysUntilAvailable = Math.ceil(
         (earliestAvailability.getTime() - rangeStart.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (daysUntilAvailable <= SOON_THRESHOLD_DAYS && daysUntilAvailable > 0) {
         return {
            suitability: "AVAILABLE_SOON",
            availableCapacity: 100 - capacity.peakAllocation,
            peakAllocation: capacity.peakAllocation,
            availableFromDate: earliestAvailability,
            conflictDetails: [`Available from ${earliestAvailability.toISOString().slice(0, 10)}`],
         };
      }
   }

   if (capacity.minimumAvailableCapacity > 0) {
      return {
         suitability: "PARTIALLY_AVAILABLE",
         availableCapacity: capacity.minimumAvailableCapacity,
         peakAllocation: capacity.peakAllocation,
         availableFromDate: null,
         conflictDetails: [`Only ${capacity.minimumAvailableCapacity}% available during requested period`],
      };
   }

   return {
      suitability: "CONFLICT",
      availableCapacity: 0,
      peakAllocation: capacity.peakAllocation,
      availableFromDate: null,
      conflictDetails: capacity.conflictingAssignments.map(
         (a) => `Conflict: ${a.allocationPercentage}% until ${a.plannedReleaseDate?.toISOString().slice(0, 1) ?? "ongoing"}`,
      ),
   };
}

function findEarliestAvailability(
   assignments: CapacityAssignment[],
   rangeStart: Date,
   rangeEnd: Date,
   requestedAllocation: number,
): Date | null {
   const eventDates = new Set<number>();
   eventDates.add(rangeStart.getTime());

   for (const a of assignments) {
      const range = getAssignmentEffectiveRange(a);
      if (!range) continue;
      if (range.end >= rangeStart && range.end <= rangeEnd) {
         const nextDay = new Date(range.end);
         nextDay.setDate(nextDay.getDate() + 1);
         eventDates.add(nextDay.getTime());
      }
      if (a.plannedReleaseDate && a.plannedReleaseDate >= rangeStart && a.plannedReleaseDate <= rangeEnd) {
         eventDates.add(a.plannedReleaseDate.getTime());
      }
   }

   const sortedDates = Array.from(eventDates).sort((a, b) => a - b);

   for (const time of sortedDates) {
      const date = new Date(time);
      if (date > rangeEnd) break;
      const peak = getPeakAllocationInRange(assignments, date, rangeEnd);
      if (peak + requestedAllocation <= 100) {
         return date;
      }
   }

   return null;
}

export const SUITABILITY_LABEL: Record<CandidateSuitability, string> = {
   AVAILABLE_NOW: "Available Now",
   PARTIALLY_AVAILABLE: "Partially Available",
   AVAILABLE_SOON: "Available Soon",
   CONFLICT: "Conflict",
};
