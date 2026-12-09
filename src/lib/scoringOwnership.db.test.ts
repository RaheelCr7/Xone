import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn(() => false),
}));
vi.mock("@/lib/auditLog", async (importOriginal) => {
   const original = await importOriginal<typeof import("@/lib/auditLog")>();
   return { ...original, writeOperationalAudit: vi.fn(original.writeOperationalAudit) };
});

import { writeOperationalAudit } from "@/lib/auditLog";
import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { changeAssignmentTeamLead, moveResource } from "@/lib/resourceTransfers";
import { resolveEffectiveResourceContext } from "@/lib/resource/public";
import { authorizeScoring, resolveScoringOwnership } from "@/lib/performance/scoringOwnership";
import { submitWeeklyScore } from "@/lib/scoring";
import { overrideScore } from "@/lib/performance/scoreOverride";
import { parseRevisionHistory } from "@/lib/performance/scoreRevisions";
import { getUnscoredWorkByOwner, getScoringWork, listOwnershipProblems } from "@/lib/performance/scoringQueue";

const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

interface World {
   hod: number; dm: number; tlA: number; tlB: number; tlC: number; mgr: number; emp: number; mgmt: number;
   artea: number; cfg: number; cb: number; periods: number[];
   management: UserWithRole;
}

/** hod <- dm <- tlA/tlB/tlC <- emp; projects Artea (TL-A, TL-B), CFG (TL-B), CB Bank (TL-C). Weekly periods P0..P7 start today. */
async function seedWorld(options: { second_hod?: boolean } = {}): Promise<World> {
   await resetDatabase();
   const role = async (name: string, top = false) => (await prisma.role.create({ data: { name, isTopOfHierarchy: top } })).id;
   const [rHod, rDm, rTl, rDev, rMgmt] = await Promise.all([role("Head of Delivery", true), role("Development Manager"), role("Team Lead"), role("Developer"), role("Management")]);
   const user = async (username: string, roleId: number, reportsToId: number | null = null) =>
      (await prisma.user.create({ data: { username, fullName: username.toUpperCase(), passwordHash: "x", roleId, reportsToId } })).id;
   const hod = await user("hod", rHod);
   if (options.second_hod) await user("hod2", rHod);
   const dm = await user("dm", rDm, hod);
   const mgmt = await user("mgmt", rMgmt);
   const tlA = await user("tla", rTl, dm), tlB = await user("tlb", rTl, dm), tlC = await user("tlc", rTl, dm);
   const mgr = await user("mgr", rDm, hod);
   const emp = await user("emp", rDev, mgr);

   const project = (code: string, tls: number[]) => createProject({ projectCode: code, name: code, developmentManagerUserId: dm, initialTeamLeadUserIds: tls, leadershipAllocationPercentages: { [dm]: 10, ...Object.fromEntries(tls.map(id => [id, 10])) }, createdBy: hod });
   const artea = (await project("Artea", [tlA, tlB])).id;
   const cfg = (await project("CFG", [tlB])).id;
   const cb = (await project("CBBank", [tlC])).id;

   const template = await prisma.kpiTemplate.create({ data: { roleId: rDev, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   void template;
   const periods: number[] = [];
   for (let k = 0; k < 8; k++) {
      periods.push((await prisma.reviewPeriod.create({ data: { type: "WEEKLY", label: `P${k}`, startDate: day(7 * k), endDate: day(7 * k + 7), status: "SCORING" } })).id);
   }
   const management = { id: mgmt, caps: ["canManagePerformance"] } as unknown as UserWithRole;
   return { hod, dm, tlA, tlB, tlC, mgr, emp, mgmt, artea, cfg, cb, periods, management };
}

const assign = (w: World, o: { project: number; lead: number; pct: number; start: number; end?: number }) => createAssignment({
   projectId: o.project, userId: w.emp, teamLeadUserId: o.lead, requireTeamLead: true, allocationPercentage: o.pct,
   startDate: day(o.start), plannedReleaseDate: o.end === undefined ? null : day(o.end), assignedByUserId: w.hod,
});
const ownerOf = async (w: World, k: number) => {
   const r = await resolveScoringOwnership(w.emp, w.periods[k]);
   return r.status === "RESOLVED" ? { id: r.ownership.ownerId, type: r.ownership.ownerType, state: r.ownership.resourceState } : { code: r.code };
};
const rate = (rating: "MET" | "PARTIAL" | "NOT_MET" = "MET") => [
   { kpiId: 0, kpiText: "Delivery", order: 1, rating, weight: 60 }, { kpiId: 0, kpiText: "Quality", order: 2, rating, weight: 40 },
];
async function submit(w: World, scorerId: number, k: number, rating: "MET" | "PARTIAL" | "NOT_MET" = "MET") {
   const items = await prisma.kpiTemplateItem.findMany({ orderBy: { order: "asc" } });
   return submitWeeklyScore({ scorerId, targetUserId: w.emp, reviewPeriodId: w.periods[k], comment: null, ratings: rate(rating).map((r, i) => ({ ...r, kpiId: items[i].id })) });
}

describe("F2 real MySQL: effective transfer boundary", () => {
   let w: World;
   beforeEach(async () => { w = await seedWorld(); });

   it("Artea/TL-A -> CB Bank/TL-C effective on a period boundary: earlier periods keep TL-A, later periods resolve TL-C; snapshots never move", async () => {
      const source = await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      expect(await ownerOf(w, 0)).toMatchObject({ id: w.tlA, type: "TEAM_LEAD" });

      // Historical review under TL-A (P1 = days 7..14) is created BEFORE the move exists.
      await submit(w, w.tlA, 1);
      const before = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] } });
      expect(before).toMatchObject({ scoringOwnerId: w.tlA, scoringOwnerType: "TEAM_LEAD", scoringResourceState: "SINGLE", scoringProjectName: "Artea", scoringTeamLeadId: w.tlA });

      // F1 move effective day 14 (the P1/P2 boundary).
      await moveResource({ assignmentId: source.assignment!.id, targetProjectId: w.cb, targetTeamLeadUserId: w.tlC, effectiveDate: day(14), actorId: w.hod });

      expect(await ownerOf(w, 1)).toMatchObject({ id: w.tlA });               // period ending exactly at the boundary
      expect(await ownerOf(w, 2)).toMatchObject({ id: w.tlC, type: "TEAM_LEAD" });
      expect(await ownerOf(w, 5)).toMatchObject({ id: w.tlC });

      // The stored snapshot is untouched by the transfer.
      const after = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] } });
      expect(after).toMatchObject({ scoringOwnerId: w.tlA, scoringProjectName: "Artea", scorerId: w.tlA });

      // Authorization: new TL cannot touch the old review; old TL cannot score the new period; the right TL can.
      const ctx = (actor: number, k: number) => authorizeScoring({ actorId: actor, targetUserId: w.emp, reviewPeriod: { id: w.periods[k], endDate: day(7 * k + 7) } });
      expect(await ctx(w.tlC, 1)).toMatchObject({ allowed: false });
      expect(await ctx(w.tlA, 2)).toMatchObject({ allowed: false });
      expect(await ctx(w.tlC, 2)).toMatchObject({ allowed: true });
      await expect(submit(w, w.tlA, 2)).rejects.toThrow(/not the scoring owner/);
      await submit(w, w.tlC, 2);
      expect(await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[2] } })).toMatchObject({ scoringOwnerId: w.tlC, scoringProjectName: "CBBank" });
   });

   it("a rejected review keeps its original owner through a later transfer; only that owner may resubmit, revision preserved", async () => {
      const source = await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      await submit(w, w.tlA, 1, "NOT_MET");
      const first = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] } });
      await prisma.weeklyScore.update({ where: { id: first.id }, data: { status: "REJECTED", rejectionNote: "more evidence", currentApproverId: null } });

      await moveResource({ assignmentId: source.assignment!.id, targetProjectId: w.cb, targetTeamLeadUserId: w.tlC, effectiveDate: day(14), actorId: w.hod });
      expect(await ownerOf(w, 4)).toMatchObject({ id: w.tlC });               // today's resolution moved on

      await expect(submit(w, w.tlC, 1)).rejects.toThrow(/belongs to another scorer/);
      await submit(w, w.tlA, 1, "MET");
      const resubmitted = await prisma.weeklyScore.findUniqueOrThrow({ where: { id: first.id } });
      expect(resubmitted).toMatchObject({ scoringOwnerId: w.tlA, scoringProjectName: "Artea", scorerId: w.tlA, revision: 2, status: "PENDING" });
      const history = parseRevisionHistory(resubmitted.revisionHistory);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ revision: 1, status: "REJECTED", rejectionNote: "more evidence" });
   });
});

describe("F2 real MySQL: Team Lead change boundary", () => {
   it("periods before the effective date -> TL-A, after -> TL-B (same project)", async () => {
      const w = await seedWorld();
      const source = await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      await changeAssignmentTeamLead({ assignmentId: source.assignment!.id, targetTeamLeadUserId: w.tlB, effectiveDate: day(14), actorId: w.hod });
      expect(await ownerOf(w, 0)).toMatchObject({ id: w.tlA });
      expect(await ownerOf(w, 1)).toMatchObject({ id: w.tlA });
      expect(await ownerOf(w, 2)).toMatchObject({ id: w.tlB });
      expect(await ownerOf(w, 3)).toMatchObject({ id: w.tlB });
   });
});

describe("F2 real MySQL: single -> shared -> single", () => {
   it("Artea 50% throughout; CFG 50% only on days 14..28: shared periods belong to the HOD, others to TL-A; historical scores untouched", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.artea, lead: w.tlA, pct: 50, start: -30 });
      await assign(w, { project: w.cfg, lead: w.tlB, pct: 50, start: 14, end: 28 });   // future assignment, then ends

      expect(await ownerOf(w, 0)).toMatchObject({ id: w.tlA, state: "SINGLE" });
      expect(await ownerOf(w, 1)).toMatchObject({ id: w.tlA });                        // future CFG not effective yet
      expect(await ownerOf(w, 2)).toMatchObject({ id: w.hod, type: "HOD", state: "SHARED" });
      expect(await ownerOf(w, 3)).toMatchObject({ id: w.hod });
      expect(await ownerOf(w, 4)).toMatchObject({ id: w.tlA, type: "TEAM_LEAD", state: "SINGLE" }); // back to one project

      await submit(w, w.tlA, 1);
      await submit(w, w.hod, 2);
      // A review already exists for period 2, so it is governed by its stored owner.
      await expect(submit(w, w.tlA, 2)).rejects.toThrow(/belongs to another scorer/);
      await expect(submit(w, w.tlB, 2)).rejects.toThrow(/belongs to another scorer/);
      // Period 3 has no review yet: the resolved owner (HOD) is enforced.
      await expect(submit(w, w.tlA, 3)).rejects.toThrow(/not the scoring owner/);
      await expect(submit(w, w.tlB, 3)).rejects.toThrow(/not the scoring owner/);
      const shared = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[2] } });
      expect(shared).toMatchObject({ scoringOwnerType: "HOD", scoringResourceState: "SHARED", scoringProjectCount: 2, scoringProjectId: null, scorerId: w.hod });

      // A later single-project state does not rewrite the shared review, and the earlier single one is unchanged.
      expect(await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[2] } })).toMatchObject({ scoringOwnerId: w.hod });
      expect(await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] } })).toMatchObject({ scoringOwnerId: w.tlA, scoringResourceState: "SINGLE" });
   });
});

describe("F2 real MySQL: Bench, configuration failures and F1 contract", () => {
   it("Bench keeps the pre-F2 direct-manager rule and F1 still reports Bench", async () => {
      const w = await seedWorld();
      expect(await ownerOf(w, 0)).toMatchObject({ id: w.mgr, type: "MANAGER_FALLBACK", state: "BENCH" });
      const ctx = await resolveEffectiveResourceContext(w.emp, day(1));
      expect(ctx).toMatchObject({ isBench: true, isShared: false, totalAllocation: 0 });
   });

   it("a shared resource fails closed with two Heads of Delivery, and with none", async () => {
      let w = await seedWorld({ second_hod: true });
      await assign(w, { project: w.artea, lead: w.tlA, pct: 50, start: -30 });
      await assign(w, { project: w.cfg, lead: w.tlB, pct: 50, start: -10 });
      expect(await ownerOf(w, 0)).toMatchObject({ code: "HOD_AMBIGUOUS" });
      await expect(submit(w, w.hod, 0)).rejects.toThrow(/more than one active Head of Delivery/);
      expect(await prisma.weeklyScore.count()).toBe(0);

      w = await seedWorld();
      await assign(w, { project: w.artea, lead: w.tlA, pct: 50, start: -30 });
      await assign(w, { project: w.cfg, lead: w.tlB, pct: 50, start: -10 });
      await prisma.user.update({ where: { id: w.hod }, data: { isActive: false } });
      expect(await ownerOf(w, 0)).toMatchObject({ code: "HOD_NOT_CONFIGURED" });
   });

   it("nobody is silently substituted when the Team Lead is the resource, or the Team Lead became inactive", async () => {
      const w = await seedWorld();
      const a = await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      await prisma.user.update({ where: { id: w.tlA }, data: { isActive: false } });
      expect(await ownerOf(w, 0)).toMatchObject({ code: "TEAM_LEAD_INACTIVE" });
      await prisma.user.update({ where: { id: w.tlA }, data: { isActive: true } });
      void a;
      // A Team Lead who is also a resource on the project they lead would own their own score: fail closed.
      await createAssignment({ projectId: w.artea, userId: w.tlA, teamLeadUserId: w.tlA, requireTeamLead: true, allocationPercentage: 90, startDate: day(-30), assignedByUserId: w.hod });
      const self = await resolveScoringOwnership(w.tlA, w.periods[0]);
      expect(self).toMatchObject({ status: "UNRESOLVED", code: "SELF_SCORING" });
   });
});

describe("F2 real MySQL: Management override", () => {
   it("creates a revision, keeps the original scorer/ownership/approval history, and audits atomically", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      await submit(w, w.tlA, 1, "PARTIAL");
      const score = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] }, include: { scoreItems: true, approvalSteps: true } });
      await prisma.weeklyScore.update({ where: { id: score.id }, data: { status: "APPROVED", currentApproverId: null } });
      const stepsBefore = await prisma.approvalStep.findMany({ where: { weeklyScoreId: score.id }, orderBy: { id: "asc" } });
      const delivery = score.scoreItems.find((i) => i.kpiText === "Delivery")!;

      // unauthorized and reason-less attempts change nothing
      await expect(overrideScore({ id: w.tlA, caps: ["canViewPerformanceDetail"] } as unknown as UserWithRole, { weeklyScoreId: score.id, ratings: [{ templateItemId: delivery.templateItemId!, rating: "MET" }], reason: "Trying without permission" })).rejects.toThrow(/permission/);
      await expect(overrideScore(w.management, { weeklyScoreId: score.id, ratings: [{ templateItemId: delivery.templateItemId!, rating: "MET" }], reason: "no" })).rejects.toThrow(/reason/i);
      expect((await prisma.weeklyScore.findUniqueOrThrow({ where: { id: score.id } })).revision).toBe(1);

      const result = await overrideScore(w.management, { weeklyScoreId: score.id, ratings: [{ templateItemId: delivery.templateItemId!, rating: "MET" }, { templateItemId: score.scoreItems.find((i) => i.kpiText === "Quality")!.templateItemId!, rating: "MET" }], reason: "Calibrated against peer group" });
      expect(result).toEqual({ revision: 2, averagePercent: 100 });

      const after = await prisma.weeklyScore.findUniqueOrThrow({ where: { id: score.id }, include: { scoreItems: true } });
      expect(after).toMatchObject({ status: "APPROVED", scorerId: w.tlA, scoringOwnerId: w.tlA, scoringOwnerType: "TEAM_LEAD", scoringProjectName: "Artea", revision: 2, averagePercent: 100, lastOverriddenById: w.mgmt, lastOverrideReason: "Calibrated against peer group" });
      expect(after.scoreItems.every((i) => i.rating === "MET")).toBe(true);
      expect(await prisma.approvalStep.findMany({ where: { weeklyScoreId: score.id }, orderBy: { id: "asc" } })).toEqual(stepsBefore);

      const history = parseRevisionHistory(after.revisionHistory);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ kind: "MANAGEMENT_OVERRIDE", revision: 1, averagePercent: 50, overriddenById: w.mgmt, scorerId: w.tlA });
      expect(history[0].after?.averagePercent).toBe(100);

      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "SCORE_MANAGEMENT_OVERRIDE" } });
      expect(audit).toMatchObject({ actorId: w.mgmt, targetUserId: w.emp, category: "ADMIN" });
      expect(JSON.parse(audit.details!)).toMatchObject({ reason: "Calibrated against peer group", before: { averagePercent: 50 }, after: { averagePercent: 100 }, originalScorerId: w.tlA });
   });

   it("is atomic: if the audit write fails, the score and its history are unchanged", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      await submit(w, w.tlA, 1, "PARTIAL");
      const score = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] }, include: { scoreItems: true } });
      vi.mocked(writeOperationalAudit).mockRejectedValueOnce(new Error("audit store unavailable"));
      await expect(overrideScore(w.management, { weeklyScoreId: score.id, ratings: [{ templateItemId: score.scoreItems[0].templateItemId!, rating: "MET" }], reason: "This must roll back" })).rejects.toThrow("audit store unavailable");
      const unchanged = await prisma.weeklyScore.findUniqueOrThrow({ where: { id: score.id }, include: { scoreItems: true } });
      expect(unchanged).toMatchObject({ revision: 1, averagePercent: score.averagePercent, lastOverriddenById: null, revisionHistory: null });
      expect(unchanged.scoreItems.map((i) => i.rating).sort()).toEqual(score.scoreItems.map((i) => i.rating).sort());
      expect(await prisma.auditLog.count({ where: { action: "SCORE_MANAGEMENT_OVERRIDE" } })).toBe(0);
   });
});

describe("F2 real MySQL: reminders and queues follow ownership", () => {
   it("unscored work is grouped by the dynamic owner; a rejected review stays with its stored owner after a transfer; problems are reported, top-of-hierarchy is not", async () => {
      const w = await seedWorld();
      const single = await assign(w, { project: w.artea, lead: w.tlA, pct: 100, start: -30 });
      const period = (k: number) => ({ id: w.periods[k], endDate: day(7 * k + 7) });

      let work = await getUnscoredWorkByOwner(period(1));
      expect(work.find((o) => o.ownerId === w.tlA)?.fullNames).toEqual(["EMP"]);
      expect(work.find((o) => o.ownerId === w.hod)?.fullNames ?? []).not.toContain("EMP");

      // Reject TL-A's review, then transfer the resource to TL-C from the next period on.
      await submit(w, w.tlA, 1, "NOT_MET");
      const review = await prisma.weeklyScore.findFirstOrThrow({ where: { reviewPeriodId: w.periods[1] } });
      await prisma.weeklyScore.update({ where: { id: review.id }, data: { status: "REJECTED" } });
      await moveResource({ assignmentId: single.assignment!.id, targetProjectId: w.cb, targetTeamLeadUserId: w.tlC, effectiveDate: day(14), actorId: w.hod });

      work = await getUnscoredWorkByOwner(period(1));
      expect(work.find((o) => o.ownerId === w.tlA)?.fullNames).toEqual(["EMP"]);      // resubmission stays with TL-A
      expect(work.find((o) => o.ownerId === w.tlC)?.fullNames ?? []).not.toContain("EMP");
      work = await getUnscoredWorkByOwner(period(3));
      expect(work.find((o) => o.ownerId === w.tlC)?.fullNames).toEqual(["EMP"]);      // later period: new owner
      expect(work.find((o) => o.ownerId === w.tlA)?.fullNames ?? []).not.toContain("EMP");

      const tlAWork = await getScoringWork(w.tlA, period(1));
      expect(tlAWork.rows.map((r) => r.fullName)).toEqual(["EMP"]);
      expect(tlAWork.rows[0].score?.status).toBe("REJECTED");

      // The Head of Delivery has no manager and no project: never reported as a configuration problem.
      const problems = await listOwnershipProblems(period(3));
      expect(problems.map((p) => p.fullName)).not.toContain("HOD");
   });
});
