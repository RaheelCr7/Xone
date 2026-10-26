import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { authorizeScoring, resolveScoringOwnership, resolveScoringOwnershipsForPeriod } from "@/lib/performance/scoringOwnership";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import { buildEffectiveResourceContext, type EffectiveContextAssignmentRow } from "@/lib/resource/effectiveContextCore";
import { resolveEffectiveResourceContexts } from "@/lib/resource/public";

vi.mock("@/lib/resource/public", () => ({ resolveEffectiveResourceContexts: vi.fn() }));

const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
const period = { id: 7, endDate: d("2026-03-08") };
const lead = (userId: number, fullName: string) => ({ userId, fullName, isActive: true, leadsProject: true });

function row(over: Partial<EffectiveContextAssignmentRow> & { id: number }): EffectiveContextAssignmentRow {
   return {
      projectId: 1, projectCode: "ARTEA", projectName: "Artea", projectRole: null, projectTeamId: 5, allocationPercentage: 100,
      startDate: d("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE",
      teamLead: lead(11, "TL-A"), projectTeamLead: null, currentDevelopmentManager: null, ...over,
   };
}

/** Feeds the mocked F1 contract from raw rows, using F1's own effective-date logic. */
function f1Returns(rowsByUser: Record<number, EffectiveContextAssignmentRow[]>) {
   vi.mocked(resolveEffectiveResourceContexts).mockImplementation((async (ids: number[], date: Date) =>
      new Map(ids.map((id) => [id, buildEffectiveResourceContext(id, date, rowsByUser[id] ?? [], [])]))) as never);
}
function core(over: { hod?: object[]; target?: object | null } = {}) {
   vi.mocked(prisma.user.findMany).mockImplementation((async (args: { where?: { role?: unknown; id?: unknown } }) => {
      if (args.where && "role" in args.where) return over.hod ?? [{ id: 90, fullName: "HOD" }];
      return [over.target === null ? null : (over.target ?? { id: 2, isActive: true, roleId: 4, reportsTo: { id: 70, fullName: "Manager", isActive: true, isSuspended: false } })].filter(Boolean);
   }) as never);
}

describe("F2 resolver consumes the F1 contract instead of Resource tables", () => {
   beforeEach(() => { vi.clearAllMocks(); core(); });

   it("evaluates the F1 context at endDate - 1 ms and never queries assignment/team/project tables", async () => {
      f1Returns({ 2: [row({ id: 1 })] });
      vi.mocked(prisma.reviewPeriod.findUnique).mockResolvedValue({ endDate: period.endDate } as never);
      const result = await resolveScoringOwnership(2, period.id);
      expect(result).toMatchObject({ status: "RESOLVED", ownership: { ownerId: 11, ownerType: "TEAM_LEAD" } });
      expect(resolveEffectiveResourceContexts).toHaveBeenCalledWith([2], new Date("2026-03-07T23:59:59.999Z"));
      expect(prisma.projectResourceAssignment.findMany).not.toHaveBeenCalled();
      expect(prisma.projectTeam.findMany).not.toHaveBeenCalled();
      expect(prisma.project.findMany).not.toHaveBeenCalled();
   });

   it("fails clearly (never guesses a scorer) when the Resource context is unavailable", async () => {
      vi.mocked(resolveEffectiveResourceContexts).mockRejectedValue(new Error("db down"));
      const result = (await resolveScoringOwnershipsForPeriod([2], period)).get(2);
      expect(result).toMatchObject({ status: "UNRESOLVED", code: "RESOURCE_CONTEXT_UNAVAILABLE" });
   });

   it("an ineligible or unknown target is unresolved", async () => {
      f1Returns({});
      core({ target: { id: 2, isActive: false, roleId: 4, reportsTo: null } });
      expect((await resolveScoringOwnershipsForPeriod([2], period)).get(2)).toMatchObject({ code: "TARGET_NOT_ELIGIBLE" });
   });

   it("a missing review period is unresolved", async () => {
      vi.mocked(prisma.reviewPeriod.findUnique).mockResolvedValue(null);
      expect(await resolveScoringOwnership(2, 99)).toMatchObject({ status: "UNRESOLVED", code: "REVIEW_PERIOD_NOT_FOUND" });
   });
});

describe("F2 who may score", () => {
   const sharedRows = [row({ id: 1, allocationPercentage: 50 }), row({ id: 2, projectId: 2, projectName: "CFG", allocationPercentage: 50, teamLead: lead(12, "TL-B") })];
   beforeEach(() => {
      vi.clearAllMocks();
      core();
      vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue(null);
   });
   const can = (actorId: number, target = 2) => authorizeScoring({ actorId, targetUserId: target, reviewPeriod: period });

   it("the responsible Team Lead may score their single-project resource", async () => {
      f1Returns({ 2: [row({ id: 1 })] });
      expect(await can(11)).toMatchObject({ allowed: true, source: "RESOLVED" });
   });

   it("another Team Lead (TL-B) may not score TL-A's resource", async () => {
      f1Returns({ 2: [row({ id: 1 })] });
      expect(await can(12)).toMatchObject({ allowed: false, code: "NOT_OWNER" });
   });

   it("neither project Team Lead may score a shared resource; only the HOD may", async () => {
      f1Returns({ 2: sharedRows });
      expect(await can(11)).toMatchObject({ allowed: false });
      expect(await can(12)).toMatchObject({ allowed: false });
      expect(await can(90)).toMatchObject({ allowed: true });
   });

   it("the HOD does not take over a single-project resource", async () => {
      f1Returns({ 2: [row({ id: 1 })] });
      expect(await can(90)).toMatchObject({ allowed: false });
   });

   it("an ordinary employee cannot score anyone, including themselves", async () => {
      f1Returns({ 2: [row({ id: 1 })] });
      expect(await can(55)).toMatchObject({ allowed: false });
      expect(await can(2)).toMatchObject({ allowed: false, code: "SELF_SCORING" });
   });

   it("after a transfer the NEW Team Lead cannot touch a historical review owned by the old Team Lead, and the old one cannot score the new period", async () => {
      const transferred = [row({ id: 1, plannedReleaseDate: d("2026-03-01"), status: "RELEASE_SCHEDULED" }), row({ id: 2, projectId: 3, projectName: "CB Bank", startDate: d("2026-03-01"), teamLead: lead(12, "TL-B") })];
      f1Returns({ 2: transferred });
      // Historical review (Feb period) already exists, owned by TL-A.
      vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({ scorerId: 11, scoringOwnerId: 11 } as never);
      expect(await can(12)).toMatchObject({ allowed: false, code: "NOT_OWNER" });
      expect(await can(11)).toMatchObject({ allowed: true, source: "EXISTING_REVIEW" });
      // Future period (no review yet) resolves to TL-B.
      vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue(null);
      expect(await can(11)).toMatchObject({ allowed: false });
      expect(await can(12)).toMatchObject({ allowed: true });
   });

   it("a legacy review (no ownership snapshot) is governed by its original scorer", async () => {
      vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({ scorerId: 8, scoringOwnerId: null } as never);
      expect(await can(8)).toMatchObject({ allowed: true });
      expect(await can(11)).toMatchObject({ allowed: false });
   });

   it("unresolved ownership fails closed for everyone", async () => {
      f1Returns({ 2: sharedRows });
      core({ hod: [] });
      expect(await can(90)).toMatchObject({ allowed: false, code: "HOD_NOT_CONFIGURED" });
      expect(await can(11)).toMatchObject({ allowed: false, code: "HOD_NOT_CONFIGURED" });
   });
});

describe("F2 My scoring work is ownership-based, not hierarchy-based", () => {
   beforeEach(() => vi.clearAllMocks());

   it("a Team Lead sees single-project resources they lead; the HOD sees shared ones", async () => {
      vi.mocked(prisma.user.findMany).mockImplementation((async (args: { where?: { role?: unknown } }) => {
         if (args.where && "role" in args.where) return [{ id: 90, fullName: "HOD" }];
         return [
            { id: 2, fullName: "Single", isActive: true, roleId: 4, role: { name: "Dev" }, reportsTo: null },
            { id: 3, fullName: "Shared", isActive: true, roleId: 4, role: { name: "Dev" }, reportsTo: null },
            { id: 4, fullName: "Other TL's", isActive: true, roleId: 4, role: { name: "Dev" }, reportsTo: null },
         ];
      }) as never);
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([]);
      f1Returns({
         2: [row({ id: 1 })],
         3: [row({ id: 2 }), row({ id: 3, projectId: 2, projectName: "CFG", teamLead: lead(12, "TL-B") })],
         4: [row({ id: 4, teamLead: lead(12, "TL-B") })],
      });
      const tlA = await getScoringWork(11, period);
      expect(tlA.rows.map((r) => r.fullName)).toEqual(["Single"]);
      expect(tlA.rows[0].reason).toBe("Responsible Team Lead — Artea");
      const hod = await getScoringWork(90, period);
      expect(hod.rows.map((r) => r.fullName)).toEqual(["Shared"]);
      expect(hod.rows[0].reason).toContain("shared across 2 projects");
      const tlB = await getScoringWork(12, period);
      expect(tlB.rows.map((r) => r.fullName)).toEqual(["Other TL's"]);
   });

   it("an existing review stays with its stored owner even if resources moved afterwards", async () => {
      vi.mocked(prisma.user.findMany).mockImplementation((async (args: { where?: { role?: unknown } }) => {
         if (args.where && "role" in args.where) return [];
         return [{ id: 2, fullName: "Moved", isActive: true, roleId: 4, role: { name: "Dev" }, reportsTo: null }];
      }) as never);
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([{ id: 9, targetUserId: 2, status: "REJECTED", averagePercent: 80, scorerId: 11, scoringOwnerId: 11, scoringOwnerType: "TEAM_LEAD", scoringResourceState: "SINGLE", scoringProjectName: "Artea", scoringProjectCount: 1 }] as never);
      f1Returns({ 2: [row({ id: 1, teamLead: lead(12, "TL-B") })] });
      expect((await getScoringWork(11, period)).rows).toHaveLength(1);
      expect((await getScoringWork(12, period)).rows).toHaveLength(0);
   });

   it("people whose owner cannot be resolved are reported as problems, not silently assigned", async () => {
      vi.mocked(prisma.user.findMany).mockImplementation((async (args: { where?: { role?: unknown } }) => {
         if (args.where && "role" in args.where) return [];
         return [{ id: 3, fullName: "Shared", isActive: true, roleId: 4, role: { name: "Dev" }, reportsTo: null }];
      }) as never);
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([]);
      f1Returns({ 3: [row({ id: 2 }), row({ id: 3, projectId: 2, projectName: "CFG", teamLead: lead(12, "TL-B") })] });
      const work = await getScoringWork(11, period);
      expect(work.rows).toEqual([]);
      expect(work.problems[0]).toMatchObject({ fullName: "Shared", message: expect.stringContaining("Head of Delivery") });
   });
});
