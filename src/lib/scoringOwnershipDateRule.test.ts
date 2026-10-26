import { describe, expect, it } from "vitest";
import {
   buildEffectiveResourceContext,
   type DevelopmentManagerPeriodRow,
   type EffectiveContextAssignmentRow,
} from "@/lib/resource/effectiveContextCore";
import { decideScoringOwnership, describeOwnership, ownershipDateForPeriod, type PersonRef } from "@/lib/performance/scoringOwnershipCore";

const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const tlA = { userId: 11, fullName: "Saim TL-A", isActive: true, leadsProject: true };
const tlB = { userId: 12, fullName: "Rizwan TL-B", isActive: true, leadsProject: true };
const HOD: PersonRef = { userId: 90, fullName: "Head Of Delivery" };
const EMP = 2;

function row(over: Partial<EffectiveContextAssignmentRow> & { id: number }): EffectiveContextAssignmentRow {
   return {
      projectId: 1, projectCode: "ARTEA", projectName: "Artea", projectRole: "Developer", projectTeamId: 5,
      allocationPercentage: 100, startDate: d("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null,
      status: "ACTIVE", teamLead: tlA, projectTeamLead: null, currentDevelopmentManager: { userId: 30, fullName: "Dev Manager" }, ...over,
   };
}
const periods: DevelopmentManagerPeriodRow[] = [];

/** One weekly period; ownership is evaluated at its last instant (endDate - 1ms). */
function ownerFor(rows: EffectiveContextAssignmentRow[], period: { start: string; end: string }, extra: { hod?: PersonRef[]; manager?: { userId: number; fullName: string; isActive: boolean } | null; target?: number } = {}) {
   const ownershipDate = ownershipDateForPeriod({ endDate: d(period.end) });
   const target = extra.target ?? EMP;
   return decideScoringOwnership({
      targetUserId: target,
      ownershipDate,
      context: buildEffectiveResourceContext(target, ownershipDate, rows, periods),
      hodCandidates: extra.hod ?? [HOD],
      fallbackManager: extra.manager === undefined ? { userId: 70, fullName: "Manager", isActive: true } : extra.manager,
   });
}
const owner = (result: ReturnType<typeof ownerFor>) => result.status === "RESOLVED" ? result.ownership : null;

describe("F2 ownership date rule", () => {
   it("uses the last instant of the period (endDate is exclusive), not endDate itself", () => {
      expect(ownershipDateForPeriod({ endDate: d("2026-02-01") }).toISOString()).toBe("2026-01-31T23:59:59.999Z");
   });
});

describe("F2 single-project ownership", () => {
   it("one effective project -> the responsible Team Lead, not the generic manager", () => {
      const o = owner(ownerFor([row({ id: 1 })], { start: "2026-01-12", end: "2026-01-19" }))!;
      expect(o).toMatchObject({ ownerId: 11, ownerType: "TEAM_LEAD", resourceState: "SINGLE", projectName: "Artea", projectCount: 1, teamLeadId: 11, developmentManagerId: 30 });
      expect(o.ownerId).not.toBe(70);
   });

   it("a future second project is not effective yet -> still the existing Team Lead", () => {
      const future = row({ id: 2, projectId: 2, projectName: "CFG", projectCode: "CFG", startDate: d("2026-02-01"), status: "PLANNED", teamLead: tlB });
      const o = owner(ownerFor([row({ id: 1 }), future], { start: "2026-01-19", end: "2026-01-26" }))!;
      expect(o).toMatchObject({ ownerId: 11, ownerType: "TEAM_LEAD", resourceState: "SINGLE" });
   });

   it.each([
      ["no responsible Team Lead recorded", { teamLead: null }, "NO_RESPONSIBLE_TEAM_LEAD"],
      ["inactive Team Lead", { teamLead: { ...tlA, isActive: false } }, "TEAM_LEAD_INACTIVE"],
      ["Team Lead no longer leading the project", { teamLead: { ...tlA, leadsProject: false } }, "TEAM_LEAD_NOT_LEADING_PROJECT"],
   ])("fails closed with %s", (_label, over, code) => {
      const result = ownerFor([row({ id: 1, ...over })], { start: "2026-01-12", end: "2026-01-19" });
      expect(result).toMatchObject({ status: "UNRESOLVED", code });
   });

   it("fails closed instead of substituting anyone when the Team Lead is the resource", () => {
      const result = ownerFor([row({ id: 1, teamLead: { ...tlA, userId: EMP } })], { start: "2026-01-12", end: "2026-01-19" });
      expect(result).toMatchObject({ status: "UNRESOLVED", code: "SELF_SCORING" });
   });

   it("falls back to the F1 project-team lead only when the assignment has no snapshot (legacy)", () => {
      const o = owner(ownerFor([row({ id: 1, teamLead: null, projectTeamLead: tlB })], { start: "2026-01-12", end: "2026-01-19" }))!;
      expect(o.ownerId).toBe(12);
   });
});

describe("F2 shared-resource ownership", () => {
   const shared = [
      row({ id: 1, allocationPercentage: 50 }),
      row({ id: 2, projectId: 2, projectName: "CFG", projectCode: "CFG", allocationPercentage: 50, teamLead: tlB }),
   ];

   it("2+ effective projects -> the HOD (one owner, no per-project or averaged scoring)", () => {
      const o = owner(ownerFor(shared, { start: "2026-01-12", end: "2026-01-19" }))!;
      expect(o).toMatchObject({ ownerId: 90, ownerType: "HOD", resourceState: "SHARED", projectCount: 2, projectId: null, teamLeadId: null });
   });

   it("the HOD is resolved from configuration, never hard-coded: none or several fail closed", () => {
      expect(ownerFor(shared, { start: "2026-01-12", end: "2026-01-19" }, { hod: [] })).toMatchObject({ status: "UNRESOLVED", code: "HOD_NOT_CONFIGURED" });
      expect(ownerFor(shared, { start: "2026-01-12", end: "2026-01-19" }, { hod: [HOD, { userId: 91, fullName: "Other" }] })).toMatchObject({ status: "UNRESOLVED", code: "HOD_AMBIGUOUS" });
   });

   it("the HOD cannot score themselves", () => {
      expect(ownerFor(shared, { start: "2026-01-12", end: "2026-01-19" }, { target: 90 })).toMatchObject({ status: "UNRESOLVED", code: "SELF_SCORING" });
   });
});

describe("F2 transitions by effective date", () => {
   // Jan 1: 100% Artea (TL-A). Feb 1: + CFG 50/50 => shared. Mar 1: back to Artea only. Apr 1: Artea -> CB Bank (TL-B).
   const timeline = [
      row({ id: 1, allocationPercentage: 100, startDate: d("2026-01-01"), plannedReleaseDate: d("2026-02-01"), status: "RELEASE_SCHEDULED" }),
      row({ id: 2, allocationPercentage: 50, startDate: d("2026-02-01"), plannedReleaseDate: d("2026-03-01"), status: "RELEASE_SCHEDULED" }),
      row({ id: 3, projectId: 2, projectName: "CFG", projectCode: "CFG", allocationPercentage: 50, startDate: d("2026-02-01"), plannedReleaseDate: d("2026-03-01"), status: "RELEASE_SCHEDULED", teamLead: tlB }),
      row({ id: 4, allocationPercentage: 100, startDate: d("2026-03-01"), plannedReleaseDate: d("2026-04-01"), status: "RELEASE_SCHEDULED" }),
      row({ id: 5, projectId: 3, projectName: "CB Bank", projectCode: "CBB", allocationPercentage: 100, startDate: d("2026-04-01"), teamLead: tlB }),
   ];
   const at = (start: string, end: string) => owner(ownerFor(timeline, { start, end }))!;

   it("periods before the boundary keep TL-A; the period that ends on the boundary is still TL-A", () => {
      expect(at("2026-01-19", "2026-01-26")).toMatchObject({ ownerType: "TEAM_LEAD", ownerId: 11 });
      expect(at("2026-01-25", "2026-02-01")).toMatchObject({ ownerType: "TEAM_LEAD", ownerId: 11 });
   });
   it("single -> shared: the first period containing the boundary belongs to the HOD", () => {
      expect(at("2026-02-01", "2026-02-08")).toMatchObject({ ownerType: "HOD", ownerId: 90, resourceState: "SHARED" });
      expect(at("2026-02-15", "2026-02-22")).toMatchObject({ ownerType: "HOD" });
   });
   it("shared -> single returns ownership to that project's responsible Team Lead", () => {
      expect(at("2026-03-02", "2026-03-09")).toMatchObject({ ownerType: "TEAM_LEAD", ownerId: 11 });
   });
   it("a transfer to another project changes future ownership only", () => {
      expect(at("2026-03-23", "2026-03-30")).toMatchObject({ ownerId: 11, projectName: "Artea" });
      expect(at("2026-04-06", "2026-04-13")).toMatchObject({ ownerId: 12, projectName: "CB Bank" });
   });
});

describe("F2 Team Lead change boundary", () => {
   const rows = [
      row({ id: 1, plannedReleaseDate: d("2026-03-01"), status: "RELEASE_SCHEDULED" }),
      row({ id: 2, startDate: d("2026-03-01"), teamLead: tlB }),
   ];
   it("periods before the effective date -> TL-A, after -> TL-B", () => {
      expect(owner(ownerFor(rows, { start: "2026-02-16", end: "2026-02-23" }))!.ownerId).toBe(11);
      expect(owner(ownerFor(rows, { start: "2026-02-23", end: "2026-03-02" }))!.ownerId).toBe(12);
      expect(owner(ownerFor(rows, { start: "2026-03-09", end: "2026-03-16" }))!.ownerId).toBe(12);
   });
});

describe("F2 Bench keeps the existing rule", () => {
   it("no effective project -> the direct manager, exactly as before F2", () => {
      const o = owner(ownerFor([], { start: "2026-01-12", end: "2026-01-19" }))!;
      expect(o).toMatchObject({ ownerId: 70, ownerType: "MANAGER_FALLBACK", resourceState: "BENCH", projectCount: 0 });
   });
   it("a future-only assignment is still Bench today", () => {
      const o = owner(ownerFor([row({ id: 1, startDate: d("2026-06-01"), status: "PLANNED" })], { start: "2026-01-12", end: "2026-01-19" }))!;
      expect(o.ownerType).toBe("MANAGER_FALLBACK");
   });
   it("fails closed with no manager, an inactive manager or self", () => {
      expect(ownerFor([], { start: "2026-01-12", end: "2026-01-19" }, { manager: null })).toMatchObject({ code: "NO_FALLBACK_MANAGER" });
      expect(ownerFor([], { start: "2026-01-12", end: "2026-01-19" }, { manager: { userId: 70, fullName: "M", isActive: false } })).toMatchObject({ code: "FALLBACK_MANAGER_INACTIVE" });
      expect(ownerFor([], { start: "2026-01-12", end: "2026-01-19" }, { manager: { userId: EMP, fullName: "Me", isActive: true } })).toMatchObject({ code: "SELF_SCORING" });
   });
});

describe("F2 ownership explanation", () => {
   it("describes each owner type without exposing ids", () => {
      expect(describeOwnership({ ownerType: "TEAM_LEAD", resourceState: "SINGLE", projectName: "Artea", projectCount: 1 })).toBe("Responsible Team Lead — Artea");
      expect(describeOwnership({ ownerType: "HOD", resourceState: "SHARED", projectName: null, projectCount: 2 })).toBe("Head of Delivery — shared across 2 projects");
      expect(describeOwnership({ ownerType: "MANAGER_FALLBACK", resourceState: "BENCH", projectName: null, projectCount: 0 })).toContain("Direct manager");
      expect(describeOwnership({ ownerType: "LEGACY", resourceState: null, projectName: null, projectCount: null })).toContain("before dynamic scoring ownership");
      expect(describeOwnership({ ownerType: null, resourceState: null, projectName: null, projectCount: null })).toContain("before dynamic scoring ownership");
   });
});
