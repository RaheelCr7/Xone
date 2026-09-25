import { describe, expect, it } from "vitest";
import {
   isAssignmentEffective,
   computeTotalAllocation,
   deriveUtilizationStatus,
   computeAvailableCapacity,
   getAllocationSummary,
   type EffectiveAssignment,
} from "@/lib/resourceAllocationMath";

function makeAssignment(overrides: Partial<EffectiveAssignment> = {}): EffectiveAssignment {
   return {
      allocationPercentage: 50,
      startDate: new Date("2026-01-01"),
      plannedReleaseDate: null,
      actualReleaseDate: null,
      status: "ACTIVE",
      ...overrides,
   };
}

describe("isAssignmentEffective", () => {
   const today = new Date("2026-06-15");

   it("is effective when active and within date range", () => {
      const a = makeAssignment({ startDate: new Date("2026-06-01"), status: "ACTIVE" });
      expect(isAssignmentEffective(a, today)).toBe(true);
   });

   it("is not effective before start date", () => {
      const a = makeAssignment({ startDate: new Date("2026-07-01"), status: "ACTIVE" });
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("is not effective when cancelled", () => {
      const a = makeAssignment({ status: "CANCELLED" });
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("is not effective when released", () => {
      const a = makeAssignment({ status: "RELEASED" });
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("is effective on the day before plannedReleaseDate", () => {
      const a = makeAssignment({ plannedReleaseDate: new Date("2026-06-15") });
      const yesterday = new Date("2026-06-14");
      expect(isAssignmentEffective(a, yesterday)).toBe(true);
   });

   it("is NOT effective on plannedReleaseDate itself", () => {
      const a = makeAssignment({ plannedReleaseDate: new Date("2026-06-15") });
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("is not effective after actualReleaseDate", () => {
      const a = makeAssignment({ actualReleaseDate: new Date("2026-06-10") });
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("is effective when RELEASE_SCHEDULED but date not yet reached", () => {
      const a = makeAssignment({
         status: "RELEASE_SCHEDULED",
         plannedReleaseDate: new Date("2026-07-01"),
      });
      expect(isAssignmentEffective(a, today)).toBe(true);
   });
});

describe("computeTotalAllocation", () => {
   const today = new Date("2026-06-15");

   it("sums effective assignments only", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 50, startDate: new Date("2026-01-01") }),
         makeAssignment({ allocationPercentage: 30, startDate: new Date("2026-02-01") }),
         makeAssignment({ allocationPercentage: 40, startDate: new Date("2026-07-01") }), // future, not effective
      ];
      expect(computeTotalAllocation(assignments, today)).toBe(80);
   });

   it("returns 0 for empty array", () => {
      expect(computeTotalAllocation([], today)).toBe(0);
   });

   it("excludes cancelled assignments", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 60 }),
         makeAssignment({ allocationPercentage: 40, status: "CANCELLED" }),
      ];
      expect(computeTotalAllocation(assignments, today)).toBe(60);
   });
});

describe("deriveUtilizationStatus", () => {
   it("returns BENCH for 0%", () => {
      expect(deriveUtilizationStatus(0)).toBe("BENCH");
   });

   it("returns BENCH for negative", () => {
      expect(deriveUtilizationStatus(-10)).toBe("BENCH");
   });

   it("returns PARTIALLY_AVAILABLE for 40 percent", () => {
      expect(deriveUtilizationStatus(40)).toBe("PARTIALLY_AVAILABLE");
   });

   it("returns PARTIALLY_AVAILABLE for 99 percent", () => {
      expect(deriveUtilizationStatus(99)).toBe("PARTIALLY_AVAILABLE");
   });

   it("returns FULLY_ALLOCATED for exactly 100%", () => {
      expect(deriveUtilizationStatus(100)).toBe("FULLY_ALLOCATED");
   });

   it("returns OVERALLOCATED for >100%", () => {
      expect(deriveUtilizationStatus(101)).toBe("OVERALLOCATED");
      expect(deriveUtilizationStatus(150)).toBe("OVERALLOCATED");
   });
});

describe("computeAvailableCapacity", () => {
   it("is 100 when no allocation", () => {
      expect(computeAvailableCapacity(0)).toBe(100);
   });

   it("is 0 when fully allocated", () => {
      expect(computeAvailableCapacity(100)).toBe(0);
   });

   it("never goes below 0", () => {
      expect(computeAvailableCapacity(150)).toBe(0);
   });

   it("subtracts correctly", () => {
      expect(computeAvailableCapacity(70)).toBe(30);
   });
});

describe("getAllocationSummary", () => {
   const today = new Date("2026-06-15");

   it("computes a full summary for bench user", () => {
      const summary = getAllocationSummary([], today);
      expect(summary).toEqual({
         totalAllocation: 0,
         availableCapacity: 100,
         utilizationStatus: "BENCH",
      });
   });

   it("computes a full summary for partial user", () => {
      const assignments = [makeAssignment({ allocationPercentage: 40 })];
      const summary = getAllocationSummary(assignments, today);
      expect(summary).toEqual({
         totalAllocation: 40,
         availableCapacity: 60,
         utilizationStatus: "PARTIALLY_AVAILABLE",
      });
   });

   it("computes a full summary for fully allocated user", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 60 }),
         makeAssignment({ allocationPercentage: 40 }),
      ];
      const summary = getAllocationSummary(assignments, today);
      expect(summary.utilizationStatus).toBe("FULLY_ALLOCATED");
      expect(summary.availableCapacity).toBe(0);
   });

   it("computes a full summary for overallocated user", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 80 }),
         makeAssignment({ allocationPercentage: 50 }),
      ];
      const summary = getAllocationSummary(assignments, today);
      expect(summary.totalAllocation).toBe(130);
      expect(summary.availableCapacity).toBe(0);
      expect(summary.utilizationStatus).toBe("OVERALLOCATED");
   });
});
