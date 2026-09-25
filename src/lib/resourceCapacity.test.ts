import { describe, expect, it } from "vitest";
import {
   getOverlap,
   getPeakAllocationInRange,
   getResourceCapacity,
   assessCandidate,
   type CapacityAssignment,
} from "@/lib/resourceCapacity";

function makeCapacityAssignment(overrides: Partial<CapacityAssignment> = {}): CapacityAssignment {
   return {
      allocationPercentage: 100,
      startDate: new Date("2026-01-01"),
      plannedReleaseDate: null,
      actualReleaseDate: null,
      status: "ACTIVE",
      ...overrides,
   };
}

describe("getOverlap", () => {
   it("returns overlap when ranges intersect", () => {
      const result = getOverlap(
         new Date("2026-01-01"), new Date("2026-06-30"),
         new Date("2026-03-01"), new Date("2026-12-31"),
      );
      expect(result).not.toBeNull();
      expect(result!.overlapStart.getTime()).toBe(new Date("2026-03-01").getTime());
      expect(result!.overlapEnd.getTime()).toBe(new Date("2026-06-30").getTime());
   });

   it("returns null when ranges do not intersect", () => {
      const result = getOverlap(
         new Date("2026-01-01"), new Date("2026-03-31"),
         new Date("2026-06-01"), new Date("2026-12-31"),
      );
      expect(result).toBeNull();
   });
});

describe("getPeakAllocationInRange", () => {
   it("returns 0 when no assignments overlap", () => {
      const assignments = [
         makeCapacityAssignment({
            startDate: new Date("2025-01-01"),
            plannedReleaseDate: new Date("2025-12-31"),
         }),
      ];
      const peak = getPeakAllocationInRange(
         assignments,
         new Date("2026-01-01"),
         new Date("2026-12-31"),
      );
      expect(peak).toBe(0);
   });

   it("returns the allocation for a single overlapping assignment", () => {
      const assignments = [
         makeCapacityAssignment({ allocationPercentage: 80 }),
      ];
      const peak = getPeakAllocationInRange(
         assignments,
         new Date("2026-06-01"),
         new Date("2026-12-31"),
      );
      expect(peak).toBe(80);
   });

   it("finds the peak when assignments overlap mid-range", () => {
      const assignments = [
         makeCapacityAssignment({
            allocationPercentage: 60,
            startDate: new Date("2026-01-01"),
            plannedReleaseDate: new Date("2026-06-30"),
         }),
         makeCapacityAssignment({
            allocationPercentage: 50,
            startDate: new Date("2026-06-01"),
            plannedReleaseDate: new Date("2026-12-31"),
         }),
      ];
      // June 1-30: 60 + 50 = 110
      const peak = getPeakAllocationInRange(
         assignments,
         new Date("2026-01-01"),
         new Date("2026-12-31"),
      );
      expect(peak).toBe(110);
   });
});

describe("getResourceCapacity", () => {
   it("reports full availability for bench user", () => {
      const capacity = getResourceCapacity(
         [],
         new Date("2026-06-01"),
         new Date("2026-12-31"),
      );
      expect(capacity.peakAllocation).toBe(0);
      expect(capacity.minimumAvailableCapacity).toBe(100);
      expect(capacity.hasConflict).toBe(false);
   });

   it("reports partial availability", () => {
      const assignments = [
         makeCapacityAssignment({ allocationPercentage: 50 }),
      ];
      const capacity = getResourceCapacity(
         assignments,
         new Date("2026-06-01"),
         new Date("2026-12-31"),
      );
      expect(capacity.peakAllocation).toBe(50);
      expect(capacity.minimumAvailableCapacity).toBe(50);
      expect(capacity.hasConflict).toBe(false);
   });

   it("reports conflict when over 100", () => {
      const assignments = [
         makeCapacityAssignment({ allocationPercentage: 80 }),
         makeCapacityAssignment({ allocationPercentage: 50, startDate: new Date("2026-06-01") }),
      ];
      const capacity = getResourceCapacity(
         assignments,
         new Date("2026-06-01"),
         new Date("2026-12-31"),
      );
      expect(capacity.hasConflict).toBe(true);
   });
});

describe("assessCandidate", () => {
   it("classifies bench resource as AVAILABLE_NOW", () => {
      const assessment = assessCandidate(
         [],
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("AVAILABLE_NOW");
      expect(assessment.availableCapacity).toBe(100);
   });

   it("classifies partially available resource", () => {
      const assignments = [
         makeCapacityAssignment({ allocationPercentage: 50 }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("PARTIALLY_AVAILABLE");
      expect(assessment.availableCapacity).toBe(50);
   });

   it("classifies resource with future release as AVAILABLE_SOON", () => {
      const assignments = [
         makeCapacityAssignment({
            allocationPercentage: 100,
            startDate: new Date("2026-01-01"),
            plannedReleaseDate: new Date("2026-11-10"),
         }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("AVAILABLE_SOON");
      expect(assessment.availableFromDate).not.toBeNull();
   });

   it("classifies conflicting resource", () => {
      const assignments = [
         makeCapacityAssignment({ allocationPercentage: 100 }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("CONFLICT");
      expect(assessment.availableCapacity).toBe(0);
   });
});

describe("interval-aware availability", () => {
   it("request period after release: candidate becomes available", () => {
      // Request: Nov 1 - Dec 31
      // Assignment: 100% until Oct 31
      const assignments = [
         makeCapacityAssignment({
            allocationPercentage: 100,
            startDate: new Date("2026-01-01"),
            plannedReleaseDate: new Date("2026-10-31"),
         }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("AVAILABLE_NOW");
      expect(assessment.availableCapacity).toBe(100);
   });

   it("request period overlapping partial assignment", () => {
      // Request: Nov 1 - Dec 31, 100%
      // Assignment: 50% until Dec 31
      const assignments = [
         makeCapacityAssignment({
            allocationPercentage: 50,
            startDate: new Date("2026-01-01"),
            plannedReleaseDate: new Date("2026-12-31"),
         }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("PARTIALLY_AVAILABLE");
      expect(assessment.availableCapacity).toBe(50);
   });

   it("future assignment causes conflict", () => {
      // Request: Nov 1 - Dec 31, 100%
      // Future assignment: 100% from Nov 15
      const assignments = [
         makeCapacityAssignment({
            allocationPercentage: 100,
            startDate: new Date("2026-11-15"),
            plannedReleaseDate: new Date("2027-01-31"),
         }),
      ];
      const assessment = assessCandidate(
         assignments,
         new Date("2026-11-01"),
         new Date("2026-12-31"),
         100,
      );
      expect(assessment.suitability).toBe("CONFLICT");
   });
});
