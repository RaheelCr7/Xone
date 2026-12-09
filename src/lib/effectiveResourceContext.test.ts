import { describe, expect, it } from "vitest";
import {
   buildEffectiveResourceContext,
   developmentManagerAt,
   type DevelopmentManagerPeriodRow,
   type EffectiveContextAssignmentRow,
} from "@/lib/resource/effectiveContextCore";

const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const saim = { userId: 11, fullName: "Saim Ahmed" };
const rizwan = { userId: 12, fullName: "Rizwan" };
const oldDm = { userId: 30, fullName: "Old DM" };
const newDm = { userId: 31, fullName: "New DM" };

function row(over: Partial<EffectiveContextAssignmentRow> & { id: number }): EffectiveContextAssignmentRow {
   return {
      projectId: 1, projectCode: "ARTEA", projectName: "Artea", projectRole: "Developer", projectTeamId: 5,
      allocationPercentage: 100, startDate: d("2026-09-01"), plannedReleaseDate: null, actualReleaseDate: null,
      status: "ACTIVE", teamLead: saim, projectTeamLead: null, currentDevelopmentManager: newDm, ...over,
   };
}
const periods: DevelopmentManagerPeriodRow[] = [
   { projectId: 1, userId: 30, fullName: "Old DM", effectiveFrom: d("2026-01-01"), effectiveTo: d("2026-11-01") },
   { projectId: 1, userId: 31, fullName: "New DM", effectiveFrom: d("2026-11-01"), effectiveTo: null },
];

describe("F1 resolveEffectiveResourceContext core", () => {
   it("derives Bench when there is no effective assignment (no stored flag)", () => {
      const context = buildEffectiveResourceContext(1, d("2026-09-26"), [], []);
      expect(context).toMatchObject({ isBench: true, isShared: false, totalAllocation: 0, utilizationStatus: "BENCH", assignments: [] });
   });

   it("derives Shared from two overlapping effective assignments and sums allocation", () => {
      const context = buildEffectiveResourceContext(1, d("2026-09-26"), [
         row({ id: 1, allocationPercentage: 50 }),
         row({ id: 2, projectId: 2, projectName: "CFG", projectCode: "CFG", allocationPercentage: 50, teamLead: rizwan }),
      ], []);
      expect(context.isShared).toBe(true);
      expect(context.isBench).toBe(false);
      expect(context.totalAllocation).toBe(100);
      expect(context.utilizationStatus).toBe("FULLY_ALLOCATED");
   });

   it("a single project is not shared", () => {
      expect(buildEffectiveResourceContext(1, d("2026-09-26"), [row({ id: 1 })], []).isShared).toBe(false);
   });

   it("keeps a future assignment out of the effective set until its start date", () => {
      const future = row({ id: 3, projectId: 2, projectName: "CB Bank", startDate: d("2026-11-01"), status: "PLANNED", teamLead: rizwan });
      const before = buildEffectiveResourceContext(1, d("2026-10-31"), [row({ id: 1, plannedReleaseDate: d("2026-11-01"), status: "RELEASE_SCHEDULED" }), future], []);
      expect(before.assignments.map((a) => a.assignmentId)).toEqual([1]);
      expect(before.futureAssignments.map((a) => a.assignmentId)).toEqual([3]);
      const onBoundary = buildEffectiveResourceContext(1, d("2026-11-01"), [row({ id: 1, plannedReleaseDate: d("2026-11-01"), status: "RELEASE_SCHEDULED" }), future], []);
      expect(onBoundary.assignments.map((a) => a.assignmentId)).toEqual([3]);
      expect(onBoundary.isShared).toBe(false);
   });

   it("returns the assignment's own Team Lead snapshot, not the project team's current lead", () => {
      const context = buildEffectiveResourceContext(1, d("2026-09-26"), [
         row({ id: 1, teamLead: saim, projectTeamLead: rizwan }),
         row({ id: 2, projectId: 2, teamLead: null, projectTeamLead: rizwan }),
      ], []);
      // F2 extension: validity flags default to true when the loader does not assert them.
      expect(context.assignments[0].responsibleTeamLead).toEqual({ ...saim, source: "ASSIGNMENT", isActive: true, leadsProject: true });
      expect(context.assignments[1].responsibleTeamLead).toEqual({ ...rizwan, source: "PROJECT_TEAM", isActive: true, leadsProject: true });
   });

   it("resolves the Development Manager in office on the effective date", () => {
      const october = buildEffectiveResourceContext(1, d("2026-10-15"), [row({ id: 1 })], periods);
      const december = buildEffectiveResourceContext(1, d("2026-12-01"), [row({ id: 1 })], periods);
      expect(october.assignments[0].developmentManager).toEqual(oldDm);
      expect(december.assignments[0].developmentManager).toEqual(newDm);
   });

   it("falls back to the current Development Manager when no history exists yet", () => {
      expect(developmentManagerAt(1, d("2026-09-26"), [], newDm)).toEqual(newDm);
      expect(developmentManagerAt(1, d("2025-01-01"), periods, newDm)).toBeNull();
   });

   it("ignores cancelled assignments entirely", () => {
      const context = buildEffectiveResourceContext(1, d("2026-09-26"), [row({ id: 1, status: "CANCELLED" })], []);
      expect(context.isBench).toBe(true);
      expect(context.futureAssignments).toEqual([]);
   });
});

it("includes the project's manager alongside the assignment lead and development manager", () => {
   const projectManager = {userId:99, fullName:"Project Manager", roleName:"Head of Program Management"};
   const context = buildEffectiveResourceContext(1, d("2026-09-26"), [row({id:1, projectManager})], []);
   expect(context.assignments[0]).toMatchObject({projectManager, responsibleTeamLead:{userId:saim.userId}, developmentManager:newDm});
});
