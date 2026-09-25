import { describe, expect, it } from "vitest";
import {
   isAssignmentEffective,
   computeTotalAllocation,
   deriveUtilizationStatus,
   computeAvailableCapacity,
   type EffectiveAssignment,
} from "@/lib/resourceAllocationMath";

function makeAssignment(overdates: Partial<EffectiveAssignment> = {}): EffectiveAssignment {
   return {
      allocationPercentage: 50,
      startDate: new Date("2026-01-01"),
      plannedReleaseDate: null,
      actualReleaseDate: null,
      status: "ACTIVE",
      ...overdates,
   };
}

describe("release date boundary semantics", () => {
   it("future planned release still counts before effective date", () => {
      const a = makeAssignment({
         allocationPercentage: 70,
         startDate: new Date("2026-01-01"),
         plannedReleaseDate: new Date("2026-10-15"),
         status: "RELEASE_SCHEDULED",
      });
      const beforeRelease = new Date("2026-10-14");
      expect(isAssignmentEffective(a, beforeRelease)).toBe(true);
   });

   it("release stops counting on effective date", () => {
      const a = makeAssignment({
         allocationPercentage: 70,
         startDate: new Date("2026-01-01"),
         plannedReleaseDate: new Date("2026-10-15"),
         status: "RELEASE_SCHEDULED",
      });
      const onRelease = new Date("2026-10-15");
      expect(isAssignmentEffective(a, onRelease)).toBe(false);
   });

   it("fully released resource becomes bench", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 100, status: "RELEASED" }),
      ];
      const today = new Date("2026-06-15");
      expect(computeTotalAllocation(assignments, today)).toBe(0);
      expect(deriveUtilizationStatus(0)).toBe("BENCH");
   });

   it("release of one project preserves other assignments", () => {
      const assignments = [
         makeAssignment({
            allocationPercentage: 70,
            startDate: new Date("2026-01-01"),
            plannedReleaseDate: new Date("2026-10-15"),
            status: "RELEASE_SCHEDULED",
         }),
         makeAssignment({
            allocationPercentage: 30,
            startDate: new Date("2026-01-01"),
            status: "ACTIVE",
         }),
      ];
      const today = new Date("2026-06-15");
      expect(computeTotalAllocation(assignments, today)).toBe(100);

      // After first assignment is released
      const afterRelease = new Date("2026-10-15");
      expect(computeTotalAllocation(assignments, afterRelease)).toBe(30);
   });
});

describe("over-allocation detection", () => {
   it("detects overallocation when adding to existing allocation", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 80 }),
      ];
      const today = new Date("2026-06-15");
      const currentTotal = computeTotalAllocation(assignments, today);
      const proposed = 50;
      const wouldBeTotal = currentTotal + proposed;
      expect(wouldBeTotal).toBe(130);
      expect(wouldBeTotal > 100).toBe(true);
      expect(deriveUtilizationStatus(wouldBeTotal)).toBe("OVERALLOCATED");
   });

   it("does not flag overallocation under 100", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 40 }),
      ];
      const today = new Date("2026-06-15");
      const currentTotal = computeTotalAllocation(assignments, today);
      const proposed = 50;
      const wouldBeTotal = currentTotal + proposed;
      expect(wouldBeTotal).toBe(90);
      expect(wouldBeTotal > 100).toBe(false);
      expect(deriveUtilizationStatus(wouldBeTotal)).toBe("PARTIALLY_AVAILABLE");
   });
});

describe("multiple concurrent assignments", () => {
   it("sums multiple project allocations correctly", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 70, startDate: new Date("2026-01-01") }),
         makeAssignment({ allocationPercentage: 30, startDate: new Date("2026-02-01") }),
      ];
      const today = new Date("2026-06-15");
      expect(computeTotalAllocation(assignments, today)).toBe(100);
      expect(deriveUtilizationStatus(100)).toBe("FULLY_ALLOCATED");
   });

   it("handles three projects summing over 100", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 50 }),
         makeAssignment({ allocationPercentage: 40 }),
         makeAssignment({ allocationPercentage: 30 }),
      ];
      const today = new Date("2026-06-15");
      expect(computeTotalAllocation(assignments, today)).toBe(120);
      expect(computeAvailableCapacity(120)).toBe(0);
      expect(deriveUtilizationStatus(120)).toBe("OVERALLOCATED");
   });
});

describe("edge cases", () => {
   it("PLANNED status assignment starting in future is not yet effective", () => {
      const a = makeAssignment({
         allocationPercentage: 50,
         startDate: new Date("2026-12-01"),
         status: "PLANNED",
      });
      const today = new Date("2026-06-15");
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("PLANNED status assignment with past start date IS effective", () => {
      const a = makeAssignment({
         allocationPercentage: 50,
         startDate: new Date("2026-01-01"),
         status: "PLANNED",
      });
      const today = new Date("2026-06-15");
      expect(isAssignmentEffective(a, today)).toBe(true);
   });

   it("cancelled assignment never counts", () => {
      const a = makeAssignment({ status: "CANCELLED", allocationPercentage: 100 });
      const today = new Date("2026-06-15");
      expect(isAssignmentEffective(a, today)).toBe(false);
   });

   it("assignment with 0 allocation counts as 0 toward total", () => {
      const assignments = [
         makeAssignment({ allocationPercentage: 0 }),
      ];
      const today = new Date("2026-06-15");
      expect(computeTotalAllocation(assignments, today)).toBe(0);
   });
});
