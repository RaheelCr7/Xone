import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[]; superAdmin?: boolean }, capability: string) => user.superAdmin === true || user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
}));
vi.mock("@/lib/auditLog", async (importOriginal) => {
   const original = await importOriginal<typeof import("@/lib/auditLog")>();
   return { ...original, writeOperationalAudit: vi.fn(original.writeOperationalAudit) };
});

import { writeOperationalAudit } from "@/lib/auditLog";
import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { moveResource } from "@/lib/resourceTransfers";
import { resolveEffectiveResourceContext } from "@/lib/resource/effectiveContext";
import { authorizeScoring, resolveScoringOwnership } from "@/lib/performance/scoringOwnership";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import { getResourceScope } from "@/lib/authorization";
import { submitWeeklyScore } from "@/lib/scoring";
import { overrideScore } from "@/lib/performance/scoreOverride";
import { getProjectReadiness, backfillAssignmentTeamLeadsAs } from "@/lib/project/readiness";
import { backfillAssignmentTeamLeads } from "@/lib/project/readinessAccess";
import { addWorkflowAttentionItems, type AttentionItem } from "@/lib/insights/attentionCentre";
import { runV1Reconciliation } from "@/lib/reconcile/v1Reconcile";
import { executeAITool } from "@/lib/ai/toolRegistry";
import { cancelLeave, decideLeave, submitLeave } from "@/lib/leave/leaveService";
import { resolveUserAvailability } from "@/lib/leave/availability";
import { addCalendarDays, formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";

const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const D = (n: number) => formatCalendarDay(addCalendarDays(localCalendarDay(), n));
const as = (id: number, caps: string[] = [], extra: object = {}) => ({ id, caps, role: { isTopOfHierarchy: false }, ...extra }) as unknown as UserWithRole;

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

interface World { hod: number; dm: number; tlA: number; tlB: number; mgr: number; emp: number; emp2: number; bench: number; mgmt: number; admin: number; A: number; B: number; periods: number[] }

async function seedWorld(): Promise<World> {
   await resetDatabase();
   const role = async (name: string, top = false) => (await prisma.role.create({ data: { name, isTopOfHierarchy: top } })).id;
   const [rHod, rDm, rTl, rDev, rMgmt] = await Promise.all([role("Head of Delivery", true), role("Development Manager"), role("Team Lead"), role("Developer"), role("Management")]);
   const user = async (username: string, roleId: number | null, reportsToId: number | null = null) =>
      (await prisma.user.create({ data: { username, fullName: username.toUpperCase(), email: `${username}@x.test`, passwordHash: "x", roleId, reportsToId } })).id;
   const hod = await user("hod", rHod);
   const dm = await user("dm", rDm, hod);
   const mgr = await user("mgr", rDm, hod);
   const tlA = await user("tla", rTl, dm), tlB = await user("tlb", rTl, dm);
   const emp = await user("emp", rDev, mgr), emp2 = await user("emp2", rDev, mgr), bench = await user("bench", rDev, mgr);
   const mgmt = await user("mgmt", rMgmt, hod);
   const admin = await user("admin", null);
   await prisma.user.update({ where: { id: admin }, data: { isSuperAdmin: true } });
   await prisma.kpiTemplate.create({ data: { roleId: rDev, version: 1, status: "ACTIVE", effectiveFrom: day(-400), items: { create: [{ text: "Delivery", weight: 60, order: 1 }, { text: "Quality", weight: 40, order: 2 }] } } });
   const project = (code: string, lead: number) => createProject({ projectCode: code, name: code, developmentManagerUserId: dm, initialTeamLeadUserIds: [lead], leadershipAllocationPercentages: { [dm]: 10, [lead]: 10 }, createdBy: hod });
   const A = (await project("Artea", tlA)).id, B = (await project("CFG", tlB)).id;
   await prisma.leaveType.create({ data: { code: "ANNUAL", name: "Annual" } });
   const periods: number[] = [];
   for (let k = 0; k < 6; k++) periods.push((await prisma.reviewPeriod.create({ data: { type: "WEEKLY", label: `P${k}`, startDate: day(7 * k), endDate: day(7 * k + 7), status: "SCORING" } })).id);
   return { hod, dm, tlA, tlB, mgr, emp, emp2, bench, mgmt, admin, A, B, periods };
}

const assign = (w: World, o: { project: number; lead: number; user: number; pct: number; start: number; end?: number }) => createAssignment({
   projectId: o.project, userId: o.user, teamLeadUserId: o.lead, requireTeamLead: true, allocationPercentage: o.pct,
   startDate: day(o.start), plannedReleaseDate: o.end === undefined ? null : day(o.end), assignedByUserId: w.hod,
});
const legacyAssign = (w: World, project: number, user: number, pct = 100) => prisma.projectResourceAssignment.create({ data: { projectId: project, userId: user, allocationPercentage: pct, startDate: day(-30), status: "ACTIVE", assignedByUserId: w.hod } });
const period = (w: World, k: number) => ({ id: w.periods[k], endDate: day(7 * k + 7) });
const score = async (w: World, scorer: number, target: number, k: number, rating: "MET" | "PARTIAL" | "NOT_MET" = "MET") => {
   const items = await prisma.kpiTemplateItem.findMany({ orderBy: { order: "asc" } });
   return submitWeeklyScore({ scorerId: scorer, targetUserId: target, reviewPeriodId: w.periods[k], comment: null, ratings: items.map((item) => ({ kpiId: item.id, kpiText: item.text, order: item.order, rating, weight: item.weight })) });
};
const ownerOf = async (w: World, target: number, k: number) => { const r = await resolveScoringOwnership(target, w.periods[k]); return r.status === "RESOLVED" ? { id: r.ownership.ownerId, type: r.ownership.ownerType, state: r.ownership.resourceState } : { code: r.code }; };
const workflow = async (user: UserWithRole) => { const items: AttentionItem[] = []; await addWorkflowAttentionItems(items, user); return items; };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ai = async (tool: string, args: Record<string, unknown>, user: UserWithRole): Promise<any> => (await executeAITool(tool, args, { user })).result;

describe("F4 journey 1: normal project employee", () => {
   it("Team Lead sees and scores the employee; Attention clears; Management and AI agree", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.A, lead: w.tlA, user: w.emp, pct: 100, start: -30 });
      const tlA = as(w.tlA, ["canViewPerformanceDetail"]);

      expect((await getScoringWork(w.tlA, period(w, 0))).rows.map((r) => r.userId)).toEqual([w.emp]);
      expect((await getScoringWork(w.tlB, period(w, 0))).rows).toHaveLength(0);
      expect((await workflow(tlA)).map((i) => i.id)).toContain("performance-scoring-due");
      expect((await workflow(as(w.tlB, ["canViewPerformanceDetail"]))).map((i) => i.id)).not.toContain("performance-scoring-due");

      await score(w, w.tlA, w.emp, 0, "MET");
      expect((await workflow(tlA)).map((i) => i.id)).not.toContain("performance-scoring-due");           // item clears after the action
      const review = await prisma.weeklyScore.findFirstOrThrow({ where: { targetUserId: w.emp } });
      expect(review).toMatchObject({ scoringOwnerId: w.tlA, scorerId: w.tlA, averagePercent: 100 });
      expect((await getScoringWork(w.tlA, period(w, 0))).rows[0].score).toMatchObject({ id: review.id });

      const mgmt = as(w.mgmt, ["canUseAI", "canViewAllLeave", "canViewAllResources", "canViewResources", "canViewBench", "canUseAIResourceQuery"]);
      expect(await ai("getPersonAvailability", { userId: w.emp }, mgmt)).toMatchObject({ status: "AVAILABLE" });
      const bench = await ai("getBenchResources", {}, mgmt);
      expect(bench.map((b: { id: number }) => b.id)).not.toContain(w.emp);
      expect(bench.map((b: { id: number }) => b.id)).toContain(w.bench);
   });
});

describe("F4 journey 2: transfer", () => {
   it("old periods stay with TL-A, new periods move to TL-B in Resource, Performance, Attention and AI", async () => {
      const w = await seedWorld();
      const source = await assign(w, { project: w.A, lead: w.tlA, user: w.emp, pct: 100, start: -30 });
      await score(w, w.tlA, w.emp, 0);
      await moveResource({ assignmentId: source.assignment!.id, targetProjectId: w.B, targetTeamLeadUserId: w.tlB, effectiveDate: day(7), actorId: w.hod });

      // The move is effective on day 7: P0 (days 0..7) ends exactly at the boundary and stays with TL-A.
      expect(await ownerOf(w, w.emp, 0)).toMatchObject({ id: w.tlA });
      expect(await ownerOf(w, w.emp, 1)).toMatchObject({ id: w.tlB });
      expect((await getScoringWork(w.tlB, period(w, 1))).rows.map((r) => r.userId)).toEqual([w.emp]);
      expect((await getScoringWork(w.tlA, period(w, 1))).rows).toHaveLength(0);
      expect((await getScoringWork(w.tlA, period(w, 0))).rows.map((r) => r.userId)).toEqual([w.emp]);   // history keeps TL-A
      const before = await resolveEffectiveResourceContext(w.emp, day(3));
      const after = await resolveEffectiveResourceContext(w.emp, day(8));
      expect(before.assignments[0]).toMatchObject({ projectName: "Artea", responsibleTeamLead: { userId: w.tlA } });
      expect(after.assignments[0]).toMatchObject({ projectName: "CFG", responsibleTeamLead: { userId: w.tlB } });
      // The future owner is visible to the AI only through authorized public contracts (availability is unaffected by moves).
      expect(await ai("getPersonAvailability", { userId: w.emp }, as(w.mgmt, ["canUseAI", "canViewAllLeave"]))).toMatchObject({ status: "AVAILABLE" });
   });
});

describe("F4 journey 3: shared resource", () => {
   it("Shared state, Head of Delivery owns scoring, project Team Leads cannot, leave overlays without changing it", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.A, lead: w.tlA, user: w.emp2, pct: 50, start: -30 });
      await assign(w, { project: w.B, lead: w.tlB, user: w.emp2, pct: 50, start: -30 });
      expect(await resolveEffectiveResourceContext(w.emp2, day(0))).toMatchObject({ isShared: true, isBench: false });
      expect(await ownerOf(w, w.emp2, 0)).toMatchObject({ id: w.hod, type: "HOD", state: "SHARED" });
      expect((await getScoringWork(w.tlA, period(w, 0))).rows).toHaveLength(0);
      expect((await getScoringWork(w.hod, period(w, 0))).rows.map((r) => r.userId)).toContain(w.emp2);
      for (const tl of [w.tlA, w.tlB]) expect(await authorizeScoring({ actorId: tl, targetUserId: w.emp2, reviewPeriod: period(w, 0) })).toMatchObject({ allowed: false });

      const { id } = await submitLeave(as(w.emp2), { leaveTypeId: (await prisma.leaveType.findFirstOrThrow()).id, startDate: D(0), endDate: D(1), reason: "private" });
      await decideLeave(as(w.mgr), id, "APPROVED");
      expect(await resolveUserAvailability(w.emp2, localCalendarDay())).toMatchObject({ status: "ON_LEAVE" });
      expect(await resolveEffectiveResourceContext(w.emp2, day(0))).toMatchObject({ isShared: true, totalAllocation: 100 });
      expect(await ownerOf(w, w.emp2, 0)).toMatchObject({ id: w.hod });
   });
});

describe("F4 journey 4: bench", () => {
   it("Bench is derived, falls back to the direct manager for scoring, and coexists with leave", async () => {
      const w = await seedWorld();
      expect(await resolveEffectiveResourceContext(w.bench, day(0))).toMatchObject({ isBench: true, isShared: false });
      expect(await ownerOf(w, w.bench, 0)).toMatchObject({ id: w.mgr, type: "MANAGER_FALLBACK", state: "BENCH" });
      const { id } = await submitLeave(as(w.bench), { leaveTypeId: (await prisma.leaveType.findFirstOrThrow()).id, startDate: D(0), endDate: D(0) });
      await decideLeave(as(w.mgr), id, "APPROVED");
      expect(await resolveUserAvailability(w.bench, localCalendarDay())).toMatchObject({ status: "ON_LEAVE" });
      expect(await resolveEffectiveResourceContext(w.bench, day(0))).toMatchObject({ isBench: true });
      const mgmt = as(w.mgmt, ["canUseAI", "canViewAllResources", "canViewResources", "canViewBench", "canUseAIResourceQuery", "canViewAllLeave"]);
      expect((await ai("getBenchResources", {}, mgmt)).map((b: { id: number }) => b.id)).toContain(w.bench);
      expect((await ai("getLeaveToday", {}, mgmt)).map((s: { userId: number }) => s.userId)).toContain(w.bench);
   });
});

describe("F4 journey 5: leave on an assigned employee", () => {
   it("assignment unchanged; visibility and AI follow authorization; cancelling restores availability", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.A, lead: w.tlA, user: w.emp, pct: 100, start: -30 });
      const rowsBefore = await prisma.projectResourceAssignment.findMany({ orderBy: { id: "asc" } });
      const typeId = (await prisma.leaveType.findFirstOrThrow()).id;
      const { id } = await submitLeave(as(w.emp), { leaveTypeId: typeId, startDate: D(0), endDate: D(2), reason: "PRIVATE-REASON" });
      expect(await resolveUserAvailability(w.emp, localCalendarDay())).toMatchObject({ status: "AVAILABLE" });            // pending does not count
      await decideLeave(as(w.mgr), id, "APPROVED");
      expect(await prisma.projectResourceAssignment.findMany({ orderBy: { id: "asc" } })).toEqual(rowsBefore);
      expect(await resolveUserAvailability(w.emp, localCalendarDay())).toMatchObject({ status: "ON_LEAVE" });

      const tl = as(w.tlA, ["canUseAI"]), dm = as(w.dm, ["canUseAI"]), outsider = as(w.tlB, ["canUseAI"]);
      expect(await ai("getPersonAvailability", { userId: w.emp }, tl)).toMatchObject({ status: "ON_LEAVE" });
      expect(await ai("getPersonAvailability", { userId: w.emp }, dm)).toMatchObject({ status: "ON_LEAVE" });
      expect(await ai("getPersonAvailability", { userId: w.emp }, outsider)).toMatchObject({ error: expect.stringContaining("permission") });
      const text = JSON.stringify([await ai("getLeaveToday", {}, tl), await ai("getPersonAvailability", { userId: w.emp }, tl), await ai("getUnavailableNextWeek", {}, dm)]);
      expect(text).not.toContain("PRIVATE-REASON");
      expect(text).not.toContain("Annual");

      await cancelLeave(as(w.emp), id);
      expect(await resolveUserAvailability(w.emp, localCalendarDay())).toMatchObject({ status: "AVAILABLE" });
   });
});

describe("F4 journey 6: Management override", () => {
   it("keeps the original scorer, adds a revision, is audited, and reporting uses the final score", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.A, lead: w.tlA, user: w.emp, pct: 100, start: -30 });
      await score(w, w.tlA, w.emp, 0, "PARTIAL");
      const row = await prisma.weeklyScore.findFirstOrThrow({ where: { targetUserId: w.emp }, include: { scoreItems: true } });
      await prisma.weeklyScore.update({ where: { id: row.id }, data: { status: "APPROVED", currentApproverId: null } });
      await overrideScore(as(w.mgmt, ["canManagePerformance"]), { weeklyScoreId: row.id, ratings: row.scoreItems.map((item) => ({ templateItemId: item.templateItemId!, rating: "MET" as const })), reason: "Calibrated with peers" });
      const after = await prisma.weeklyScore.findUniqueOrThrow({ where: { id: row.id } });
      expect(after).toMatchObject({ revision: 2, averagePercent: 100, scorerId: w.tlA, scoringOwnerId: w.tlA, status: "APPROVED" });
      expect(await prisma.auditLog.count({ where: { action: "SCORE_MANAGEMENT_OVERRIDE" } })).toBe(1);
      expect((await getScoringWork(w.tlA, period(w, 0))).rows[0].score).toMatchObject({ averagePercent: 100 });
   });
});

describe("F4 journey 7: project leadership blocked, and remediation", () => {
   it("BLOCKED readiness, safe failures, no arbitrary owner; backfill by explicit choice makes scoring work", async () => {
      const w = await seedWorld();
      const noLeaders = (await createProject({ projectCode: "NoLead", name: "NoLead", createdBy: w.hod })).id;
      await expect(assign(w, { project: noLeaders, lead: w.tlA, user: w.emp, pct: 100, start: -1 })).rejects.toThrow(/leadership is incomplete/);
      await legacyAssign(w, noLeaders, w.emp);                                   // legacy row with no responsible Team Lead

      const rows = await getProjectReadiness();
      const blocked = rows.find((row) => row.projectCode === "NoLead")!;
      expect(blocked.state).toBe("BLOCKED");
      expect(blocked.blockers.map((b) => b.code)).toEqual(["MISSING_DEVELOPMENT_MANAGER", "NO_TEAM_LEAD", "ASSIGNMENT_MISSING_TEAM_LEAD"]);
      expect(rows.find((row) => row.projectCode === "Artea")!.state).toBe("READY");

      // scoring fails closed; nobody (manager, DM, HOD) is substituted
      expect(await ownerOf(w, w.emp, 0)).toMatchObject({ code: "NO_RESPONSIBLE_TEAM_LEAD" });
      await expect(score(w, w.mgr, w.emp, 0)).rejects.toThrow();
      await expect(score(w, w.hod, w.emp, 0)).rejects.toThrow();
      expect(await prisma.weeklyScore.count()).toBe(0);
      const admin = as(w.admin, ["canEditAssignment", "canManageProjectTeams", "canViewProjects"]);
      expect((await workflow(admin)).map((i) => i.id)).toEqual(expect.arrayContaining(["project-leadership-incomplete", "assignments-missing-team-lead"]));
      expect((await workflow(as(w.emp))).map((i) => i.id)).not.toContain("assignments-missing-team-lead");

      // the project cannot be fixed by the backfill until it has a valid Team Lead
      const assignmentId = blocked.problemAssignments[0].assignmentId;
      const [refused] = await backfillAssignmentTeamLeadsAs(w.admin, [{ assignmentId, teamLeadUserId: w.tlA }]);
      expect(refused).toMatchObject({ ok: false, message: expect.stringContaining("does not lead a team on this project") });
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: assignmentId } })).teamLeadUserId).toBeNull();
   });
});

describe("F4 controlled Team Lead backfill", () => {
   let w: World;
   let mine: number[];
   beforeEach(async () => {
      w = await seedWorld();
      await prisma.projectTeam.create({ data: { projectId: w.A, name: "second", teamLeadUserId: w.tlB } });   // TL-B also leads Artea now
      mine = [(await legacyAssign(w, w.A, w.emp)).id, (await legacyAssign(w, w.A, w.emp2)).id, (await legacyAssign(w, w.A, w.bench)).id];
      vi.mocked(writeOperationalAudit).mockClear();
   });

   it("requires the capability and an explicit selection", async () => {
      await expect(backfillAssignmentTeamLeads(as(w.emp), [{ assignmentId: mine[0], teamLeadUserId: w.tlA }])).rejects.toThrow(/permission/);
      await expect(backfillAssignmentTeamLeads(as(w.admin, ["canEditAssignment"]), [])).rejects.toThrow(/Select at least one/);
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: mine[0] } })).teamLeadUserId).toBeNull();
   });

   it("applies per assignment, audits before/after, reports partial failures, keeps rows (no new rows)", async () => {
      const outcomes = await backfillAssignmentTeamLeads(as(w.admin, ["canEditAssignment"]), [
         { assignmentId: mine[0], teamLeadUserId: w.tlA },
         { assignmentId: mine[1], teamLeadUserId: w.tlB },
         { assignmentId: mine[2], teamLeadUserId: 999999 },                     // does not lead this project
         { assignmentId: mine[0], teamLeadUserId: w.tlB },                     // listed twice
         { assignmentId: 424242, teamLeadUserId: w.tlA },                       // unknown
      ]);
      expect(outcomes.map((o) => o.ok)).toEqual([true, true, false, false, false]);
      expect(outcomes[2].message).toMatch(/does not lead a team/);
      expect(await prisma.projectResourceAssignment.count({ where: { isLeadershipBooking: false } })).toBe(3);
      const rows = await prisma.projectResourceAssignment.findMany({ where: { id: { in: mine } }, orderBy: { id: "asc" } });
      expect(rows.map((r) => r.teamLeadUserId)).toEqual([w.tlA, w.tlB, null]);
      const audits = await prisma.auditLog.findMany({ where: { action: "RESOURCE_TEAM_LEAD_BACKFILLED" }, orderBy: { id: "asc" } });
      expect(audits).toHaveLength(2);
      expect(JSON.parse(audits[0].details!.slice(audits[0].details!.indexOf("{")))).toMatchObject({ before: { teamLeadUserId: null }, after: { teamLeadUserId: w.tlA } });
      expect(audits[0].actorId).toBe(w.admin);
   });

   it("only fills assignments with no owner: an owned or ended assignment is refused, ownership never silently rewritten", async () => {
      await backfillAssignmentTeamLeadsAs(w.admin, [{ assignmentId: mine[0], teamLeadUserId: w.tlA }]);
      const [again] = await backfillAssignmentTeamLeadsAs(w.admin, [{ assignmentId: mine[0], teamLeadUserId: w.tlB }]);
      expect(again).toMatchObject({ ok: false, message: expect.stringContaining("Change Team Lead") });
      await prisma.projectResourceAssignment.update({ where: { id: mine[1] }, data: { status: "RELEASED", actualReleaseDate: day(-1) } });
      const [ended] = await backfillAssignmentTeamLeadsAs(w.admin, [{ assignmentId: mine[1], teamLeadUserId: w.tlA }]);
      expect(ended).toMatchObject({ ok: false, message: expect.stringContaining("ended") });
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: mine[0] } })).teamLeadUserId).toBe(w.tlA);
   });

   it("is atomic per assignment: a failing audit leaves the assignment untouched", async () => {
      vi.mocked(writeOperationalAudit).mockRejectedValueOnce(new Error("audit down"));
      await expect(backfillAssignmentTeamLeadsAs(w.admin, [{ assignmentId: mine[0], teamLeadUserId: w.tlA }])).rejects.toThrow("audit down");
      expect((await prisma.projectResourceAssignment.findUniqueOrThrow({ where: { id: mine[0] } })).teamLeadUserId).toBeNull();
   });

   it("makes scoring usable, turns the project READY, and the reconciliation loses its blocker", async () => {
      const before = await runV1Reconciliation({ now: new Date(), env: { APP_TIMEZONE: "Asia/Karachi", SESSION_SECRET: "x", APP_URL: "http://x.test", CRON_SECRET: "x" } });
      expect(before.some((f) => f.level === "BLOCKER" && /responsible Team Lead/.test(f.message))).toBe(true);
      expect(await ownerOf(w, w.emp, 0)).toMatchObject({ code: "NO_RESPONSIBLE_TEAM_LEAD" });
      await backfillAssignmentTeamLeadsAs(w.admin, mine.map((assignmentId) => ({ assignmentId, teamLeadUserId: w.tlA })));
      expect(await ownerOf(w, w.emp, 0)).toMatchObject({ id: w.tlA, type: "TEAM_LEAD" });
      await score(w, w.tlA, w.emp, 0);
      expect((await getProjectReadiness(w.A))[0].state).toBe("READY");
      const after = await runV1Reconciliation({ now: new Date(), env: { APP_TIMEZONE: "Asia/Karachi", SESSION_SECRET: "x", APP_URL: "http://x.test", CRON_SECRET: "x" } });
      // The fixture has no Admin Roles or templates for the other roles; those two configuration blockers may remain, nothing about ownership.
      expect(after.filter((f) => f.level === "BLOCKER" && !/KPI template|Performance capability/.test(f.message)).map((f) => f.message)).toEqual([]);
      expect(after.some((f) => f.level === "BLOCKER" && /Performance capability/.test(f.message))).toBe(true);
   });
});

describe("F4 Resource visibility follows F1 ownership", () => {
   it("a Team Lead sees owned resources only, a Development Manager sees their projects, an organization viewer sees everyone", async () => {
      const w = await seedWorld();
      await assign(w, { project: w.A, lead: w.tlA, user: w.emp, pct: 100, start: -30 });
      await assign(w, { project: w.B, lead: w.tlB, user: w.emp2, pct: 100, start: -30 });
      const tl = await getResourceScope(as(w.tlA, ["canViewResources"]));
      expect(tl).toEqual(expect.arrayContaining([w.tlA, w.emp]));
      expect(tl).not.toContain(w.emp2);
      const dm = await getResourceScope(as(w.dm, ["canViewResources"]));
      expect(dm).toEqual(expect.arrayContaining([w.emp, w.emp2]));           // DM of both projects (also reports)
      const otherTl = await getResourceScope(as(w.tlB, ["canViewResources"]));
      expect(otherTl).toContain(w.emp2);
      expect(otherTl).not.toContain(w.emp);
      expect(await getResourceScope(as(w.mgr, ["canViewResources"]))).toEqual([w.mgr]); // Project-scoped resource permission does not grant unrelated reporting-line access.
      expect((await getResourceScope(as(w.mgmt, ["canViewAllResources"]))).length).toBeGreaterThanOrEqual(9);
      expect(await getResourceScope(as(w.emp))).toEqual([w.emp]);
   });
});
