import { describe, expect, it } from "vitest";
import { assessIntervalCapacity, isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { planRevision, RevisionPlanError } from "@/lib/resourceRevisionMath";

const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const now = d("2026-09-26");
const active = { startDate: d("2026-09-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE" };

describe("F1 assignment revision planning", () => {
   it("closes the outgoing assignment on the exact instant the successor starts", () => {
      const plan = planRevision(active, d("2026-11-01"), now);
      expect(plan.closeAt.getTime()).toBe(plan.successorStart.getTime());
      expect(plan.successorStatus).toBe("PLANNED");
   });

   it("same-day boundary never counts as an overlap (Artea until 01 Nov, CB Bank from 01 Nov)", () => {
      const boundary = d("2026-11-01");
      const artea = { ...active, allocationPercentage: 100, plannedReleaseDate: boundary, status: "RELEASE_SCHEDULED" };
      expect(isAssignmentEffective(artea, d("2026-10-31"))).toBe(true);
      expect(isAssignmentEffective(artea, boundary)).toBe(false);
      const capacity = assessIntervalCapacity([artea], { allocationPercentage: 100, startDate: boundary });
      expect(capacity.maximumResultingAllocation).toBe(100);
      expect(capacity.isOverallocated).toBe(false);
   });

   it("starts ACTIVE when the effective date is today", () => {
      expect(planRevision(active, d("2026-09-26"), d("2026-09-26T09:30:00.000Z")).successorStatus).toBe("ACTIVE");
   });

   it("supports scheduling a move inside an upcoming booking", () => {
      const plan = planRevision({ ...active, status: "PLANNED", startDate: d("2026-10-01") }, d("2026-11-01"), now);
      expect(plan.successorStatus).toBe("PLANNED");
      expect(plan.closeAt).toEqual(d("2026-11-01"));
   });

   it("keeps a previous planned release for the caller (Team Lead change inherits it)", () => {
      const scheduled = { ...active, status: "RELEASE_SCHEDULED", plannedReleaseDate: d("2026-12-31") };
      expect(planRevision(scheduled, d("2026-11-01"), now).previousPlannedRelease).toEqual(d("2026-12-31"));
   });

   it.each([
      ["a past effective date", active, d("2026-09-01"), /past/],
      ["not after the assignment start", { ...active, startDate: d("2026-10-01") }, d("2026-10-01"), /after the assignment's start/],
      ["an already released assignment", { ...active, actualReleaseDate: d("2026-09-20") }, d("2026-11-01"), /already released/],
      ["an assignment that already ends earlier", { ...active, status: "RELEASE_SCHEDULED", plannedReleaseDate: d("2026-10-15") }, d("2026-11-01"), /already ends before/],
   ])("rejects %s", (_label, assignment, effective, message) => {
      expect(() => planRevision(assignment, effective, now)).toThrow(RevisionPlanError);
      expect(() => planRevision(assignment, effective, now)).toThrow(message);
   });
});
