import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
}));
vi.mock("@/lib/auditLog", async (importOriginal) => {
   const original = await importOriginal<typeof import("@/lib/auditLog")>();
   return { ...original, writeOperationalAudit: vi.fn(original.writeOperationalAudit) };
});

import { notify } from "@/lib/email";
import { writeOperationalAudit } from "@/lib/auditLog";
import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { resolveEffectiveResourceContext } from "@/lib/resource/public";
import { cancelLeave, createLeaveType, decideLeave, LeaveError, setLeaveTypeActive, submitLeave } from "@/lib/leave/leaveService";
import { findApprovedLeaveOverlap, resolveUserAvailability } from "@/lib/leave/availability";
import { getLeaveScope } from "@/lib/leave/visibility";
import { addCalendarDays, formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";

const D = (n: number) => formatCalendarDay(addCalendarDays(localCalendarDay(), n));
const day = (n: number) => addCalendarDays(localCalendarDay(), n);
const at = (id: number, extra: object = {}) => ({ id, ...extra }) as unknown as UserWithRole;

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

interface World { hod: number; dm: number; mgr: number; mgr2: number; tl: number; emp: number; orphan: number; annual: number; sick: number; project: number }

/** hod <- dm <- tl ; hod <- mgr <- emp ; emp assigned to a project led by tl (dm = Development Manager). */
async function seedWorld(): Promise<World> {
   await resetDatabase();
   const role = async (name: string, top = false) => (await prisma.role.create({ data: { name, isTopOfHierarchy: top } })).id;
   const [rHod, rDm, rDev] = await Promise.all([role("Head of Delivery", true), role("Development Manager"), role("Developer")]);
   const user = async (username: string, roleId: number | null, reportsToId: number | null = null) =>
      (await prisma.user.create({ data: { username, fullName: username.toUpperCase(), email: `${username}@x.test`, passwordHash: "x", roleId, reportsToId } })).id;
   const hod = await user("hod", rHod);
   const dm = await user("dm", rDm, hod);
   const mgr = await user("mgr", rDm, hod);
   const mgr2 = await user("mgr2", rDm, hod);
   const tl = await user("tl", rDev, dm);
   const emp = await user("emp", rDev, mgr);
   const orphan = await user("orphan", rDev, null);
   const annual = (await prisma.leaveType.create({ data: { code: "ANNUAL", name: "Annual" } })).id;
   const sick = (await prisma.leaveType.create({ data: { code: "SICK", name: "Sick" } })).id;
   const project = (await createProject({ projectCode: "P1", name: "P1", developmentManagerUserId: dm, initialTeamLeadUserIds: [tl], leadershipAllocationPercentages: { [dm]: 50, [tl]: 50 }, createdBy: hod })).id;
   return { hod, dm, mgr, mgr2, tl, emp, orphan, annual, sick, project };
}

const submit = (w: World, o: { by?: number; type?: number; s: number; e: number; sp?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF"; ep?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF"; reason?: string }) =>
   submitLeave(at(o.by ?? w.emp), { leaveTypeId: o.type ?? w.annual, startDate: D(o.s), endDate: D(o.e), startPortion: o.sp, endPortion: o.ep, reason: o.reason ?? "private reason" });
const rejects = async (p: Promise<unknown>, pattern: RegExp) => { await expect(p).rejects.toThrow(pattern); };

describe("F3 real MySQL: submission and approval", () => {
   let w: World;
   beforeEach(async () => { w = await seedWorld(); vi.mocked(notify).mockClear(); });

   it("snapshots the direct manager, audits transactionally, notifies without leaking the reason", async () => {
      const { id, approverId } = await submit(w, { s: 3, e: 5, reason: "family matter SECRET" });
      expect(approverId).toBe(w.mgr);
      const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ status: "PENDING", approverId: w.mgr, approverSource: "DIRECT_MANAGER", reason: "family matter SECRET" });
      const audit = await prisma.auditLog.findMany({ where: { action: "LEAVE_SUBMITTED" } });
      expect(audit).toHaveLength(1);
      expect(audit[0].details).not.toContain("SECRET");
      const call = vi.mocked(notify).mock.calls[0];
      expect(call[0]).toBe("LEAVE_REQUESTED");
      expect(call[1].userId).toBe(w.mgr);
      expect(JSON.stringify(call[1])).not.toContain("SECRET");

      await decideLeave(at(w.mgr), id, "APPROVED", "enjoy");
      expect(await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "APPROVED", decidedById: w.mgr, decisionComment: "enjoy" });
      expect(await prisma.auditLog.count({ where: { action: "LEAVE_APPROVED" } })).toBe(1);
      expect(vi.mocked(notify).mock.calls.some((c) => c[0] === "LEAVE_DECIDED" && c[1].userId === w.emp)).toBe(true);
   });

   it("only the snapshot approver decides; a project Team Lead, the requester and other managers cannot", async () => {
      const { id } = await submit(w, { s: 3, e: 3 });
      for (const actor of [w.tl, w.emp, w.mgr2, w.hod, w.dm]) await rejects(decideLeave(at(actor), id, "APPROVED"), /not the approver/);
      expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
   });

   it("rejection needs a reason; terminal states never reopen", async () => {
      const { id } = await submit(w, { s: 3, e: 3 });
      await rejects(decideLeave(at(w.mgr), id, "REJECTED", "  "), /reason is required/);
      await decideLeave(at(w.mgr), id, "REJECTED", "team is short");
      await rejects(decideLeave(at(w.mgr), id, "APPROVED"), /cannot become/);
      await rejects(cancelLeave(at(w.emp), id), /cannot become/);
      expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
   });

   it("a manager change after submission does not move the request; the new manager cannot decide it", async () => {
      const { id } = await submit(w, { s: 3, e: 4 });
      await prisma.user.update({ where: { id: w.emp }, data: { reportsToId: w.mgr2 } });
      await rejects(decideLeave(at(w.mgr2), id, "APPROVED"), /not the approver/);
      await decideLeave(at(w.mgr), id, "APPROVED");
      expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).approverId).toBe(w.mgr);
      const next = await submit(w, { s: 10, e: 10 });
      expect(next.approverId).toBe(w.mgr2);
   });

   it("without a direct manager it falls back to the single top-level user, and the top-level person cannot self-approve", async () => {
      const a = await submit(w, { by: w.orphan, s: 3, e: 3 });
      expect(a.approverId).toBe(w.hod);
      expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: a.id } })).approverSource).toBe("TOP_OF_HIERARCHY");
      await rejects(submit(w, { by: w.hod, s: 3, e: 3 }), /no active direct manager/);
      expect(await prisma.leaveRequest.count({ where: { userId: w.hod } })).toBe(0);
   });

   it("fails closed when the top level is ambiguous", async () => {
      const role = await prisma.role.findFirstOrThrow({ where: { isTopOfHierarchy: true } });
      await prisma.user.create({ data: { username: "hod2", fullName: "HOD2", passwordHash: "x", roleId: role.id } });
      await rejects(submit(w, { by: w.orphan, s: 3, e: 3 }), /more than one top-level/);
   });

   it("validates dates, type and requester state on the server", async () => {
      await rejects(submit(w, { s: 5, e: 3 }), /before the start/);
      await rejects(submit(w, { s: -5, e: -3 }), /already passed/);
      await setLeaveTypeActive(at(w.hod, { caps: ["canManageLeaveTypes"] }), w.sick, false);
      await rejects(submit(w, { type: w.sick, s: 3, e: 3 }), /not available/);
      await prisma.user.update({ where: { id: w.emp }, data: { isActive: false } });
      await rejects(submit(w, { s: 3, e: 3 }), /active users/);
   });

   it("a failing audit rolls the whole mutation back", async () => {
      vi.mocked(writeOperationalAudit).mockRejectedValueOnce(new Error("audit down"));
      await expect(submit(w, { s: 3, e: 3 })).rejects.toThrow("audit down");
      expect(await prisma.leaveRequest.count()).toBe(0);
      const { id } = await submit(w, { s: 3, e: 3 });
      vi.mocked(writeOperationalAudit).mockRejectedValueOnce(new Error("audit down"));
      await expect(decideLeave(at(w.mgr), id, "APPROVED")).rejects.toThrow("audit down");
      expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
   });

   it("cancelling approved leave notifies the approver; leave that already happened cannot be cancelled", async () => {
      const { id } = await submit(w, { s: 3, e: 3 });
      await decideLeave(at(w.mgr), id, "APPROVED");
      vi.mocked(notify).mockClear();
      await cancelLeave(at(w.emp), id);
      expect(vi.mocked(notify).mock.calls.map((c) => c[0])).toEqual(["LEAVE_CANCELLED"]);
      await rejects(cancelLeave(at(w.mgr), id), /not found/);
      const past = await prisma.leaveRequest.create({ data: { userId: w.emp, leaveTypeId: w.annual, startDate: day(-4), endDate: day(-3), status: "APPROVED", approverId: w.mgr } });
      await rejects(cancelLeave(at(w.emp), past.id), /already taken place/);
   });

   it("leave types: capability required, unique codes, audited activation", async () => {
      await rejects(createLeaveType(at(w.emp), { code: "STUDY", name: "Study", paid: true, displayOrder: 5 }), /permission/);
      const admin = at(w.hod, { caps: ["canManageLeaveTypes"] });
      await createLeaveType(admin, { code: "study", name: "Study", paid: false, displayOrder: 5 });
      await rejects(createLeaveType(admin, { code: "STUDY", name: "Study 2", paid: true, displayOrder: 6 }), /already exists/);
      const type = await prisma.leaveType.findUniqueOrThrow({ where: { code: "STUDY" } });
      await setLeaveTypeActive(admin, type.id, false);
      expect((await prisma.auditLog.findMany({ where: { action: { startsWith: "LEAVE_TYPE_" } }, orderBy: { id: "asc" } })).map((a) => a.action)).toEqual(["LEAVE_TYPE_CREATED", "LEAVE_TYPE_DEACTIVATED"]);
   });
});

describe("F3 real MySQL: overlap and races", () => {
   let w: World;
   beforeEach(async () => { w = await seedWorld(); });

   it("rejects overlapping pending/approved leave, allows adjacent days, rejected and cancelled do not block", async () => {
      const first = await submit(w, { s: 10, e: 12 });
      await rejects(submit(w, { s: 12, e: 14 }), /overlaps/);
      await submit(w, { s: 13, e: 14 });
      await decideLeave(at(w.mgr), first.id, "REJECTED", "no");
      const again = await submit(w, { s: 10, e: 12 });
      await cancelLeave(at(w.emp), again.id);
      await submit(w, { s: 11, e: 11 });
   });

   it("half days coexist only when provably non-overlapping", async () => {
      await submit(w, { s: 20, e: 20, sp: "FIRST_HALF" });
      await submit(w, { s: 20, e: 20, sp: "SECOND_HALF", type: w.sick });
      await rejects(submit(w, { s: 20, e: 20, sp: "FIRST_HALF" }), /overlaps/);
      await rejects(submit(w, { s: 19, e: 21 }), /overlaps/);
      await submit(w, { s: 22, e: 24, sp: "SECOND_HALF", ep: "FIRST_HALF" });
      await submit(w, { s: 21, e: 22, sp: "FULL_DAY", ep: "FIRST_HALF", type: w.sick });
      await rejects(submit(w, { s: 21, e: 22, sp: "FULL_DAY", ep: "FULL_DAY" }), /overlaps/);
      expect(LeaveError).toBeDefined();
   });

   it("concurrent overlapping submissions: exactly one wins", async () => {
      const results = await Promise.allSettled([submit(w, { s: 30, e: 32 }), submit(w, { s: 31, e: 33 }), submit(w, { s: 32, e: 34 })]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await prisma.leaveRequest.count({ where: { userId: w.emp } })).toBe(1);
   });

   it("approve vs reject race: one decision wins, the other is refused, final state is coherent", async () => {
      const { id } = await submit(w, { s: 40, e: 41 });
      const results = await Promise.allSettled([decideLeave(at(w.mgr), id, "APPROVED", "ok"), decideLeave(at(w.mgr), id, "REJECTED", "no")]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id } });
      expect(["APPROVED", "REJECTED"]).toContain(row.status);
      expect(row.decidedById).toBe(w.mgr);
      expect(await prisma.auditLog.count({ where: { action: { in: ["LEAVE_APPROVED", "LEAVE_REJECTED"] } } })).toBe(1);
   });

   it("approve vs cancel race never leaves an approved request the employee cancelled", async () => {
      for (let i = 0; i < 5; i++) {
         const { id } = await submit(w, { s: 50 + i * 3, e: 50 + i * 3 });
         await Promise.allSettled([decideLeave(at(w.mgr), id, "APPROVED"), cancelLeave(at(w.emp), id)]);
         const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id } });
         expect(row.status).toBe("CANCELLED");
         if (row.decidedAt) expect(row.cancelledAt!.getTime()).toBeGreaterThanOrEqual(row.decidedAt.getTime() - 1000);
      }
   });
});

describe("F3 real MySQL: availability and Resource composition", () => {
   let w: World;
   beforeEach(async () => { w = await seedWorld(); });
   const approve = async (o: Parameters<typeof submit>[1]) => { const { id } = await submit(w, o); await decideLeave(at(w.mgr), id, "APPROVED"); return id; };

   it("only approved leave changes availability; half days are partial; inactive users are INACTIVE", async () => {
      const pending = await submit(w, { s: 0, e: 0 });
      expect((await resolveUserAvailability(w.emp, day(0))).status).toBe("AVAILABLE");
      await decideLeave(at(w.mgr), pending.id, "APPROVED");
      const today = await resolveUserAvailability(w.emp, day(0));
      expect(today).toMatchObject({ status: "ON_LEAVE", leave: { leaveType: "Annual", portion: "FULL_DAY" } });
      await approve({ s: 6, e: 6, sp: "SECOND_HALF", type: w.sick });
      expect(await resolveUserAvailability(w.emp, day(6))).toMatchObject({ status: "PARTIAL", leave: { portion: "SECOND_HALF" } });
      const next = await resolveUserAvailability(w.emp, day(1));
      expect(next.status).toBe("AVAILABLE");
      expect(next.nextApprovedLeave?.startDate.getTime()).toBe(day(6).getTime());
      const rejected = await submit(w, { s: 8, e: 8 });
      await decideLeave(at(w.mgr), rejected.id, "REJECTED", "no");
      expect((await resolveUserAvailability(w.emp, day(8))).status).toBe("AVAILABLE");
      await prisma.user.update({ where: { id: w.emp }, data: { isActive: false } });
      expect((await resolveUserAvailability(w.emp, day(0))).status).toBe("INACTIVE");
      expect(await prisma.leaveRequest.count({ where: { userId: w.emp } })).toBe(3);
   });

   it("leave never changes assignments; Shared and Bench stay assignment-derived", async () => {
      const p2 = (await createProject({ projectCode: "P2", name: "P2", developmentManagerUserId: w.dm, initialTeamLeadUserIds: [w.tl], leadershipAllocationPercentages: { [w.dm]: 50, [w.tl]: 50 }, createdBy: w.hod })).id;
      const mk = (project: number, pct: number) => createAssignment({ projectId: project, userId: w.emp, teamLeadUserId: w.tl, requireTeamLead: true, allocationPercentage: pct, startDate: day(-10), plannedReleaseDate: null, assignedByUserId: w.hod });
      await mk(w.project, 50); await mk(p2, 50);
      const before = await prisma.projectResourceAssignment.findMany({ orderBy: { id: "asc" } });
      await approve({ s: 0, e: 4 });
      expect(await prisma.projectResourceAssignment.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      expect(await resolveEffectiveResourceContext(w.emp, day(0))).toMatchObject({ isShared: true, isBench: false });
      expect((await resolveUserAvailability(w.emp, day(0))).status).toBe("ON_LEAVE");

      await approve({ by: w.tl, s: 0, e: 2 }).catch(() => undefined);
      const benchContext = await resolveEffectiveResourceContext(w.orphan, day(0));
      expect(benchContext.isBench).toBe(true);
      const { id } = await submit(w, { by: w.orphan, s: 0, e: 0 });
      await decideLeave(at(w.hod), id, "APPROVED");
      expect(await resolveEffectiveResourceContext(w.orphan, day(0))).toMatchObject({ isBench: true, isShared: false });
      expect((await resolveUserAvailability(w.orphan, day(0))).status).toBe("ON_LEAVE");
   });

   it("assignment windows can be checked against approved leave (warn, not block)", async () => {
      await approve({ s: 5, e: 7 });
      expect(await findApprovedLeaveOverlap(w.emp, day(6), day(20))).toHaveLength(1);
      expect(await findApprovedLeaveOverlap(w.emp, day(8), day(20))).toHaveLength(0);
      const created = await createAssignment({ projectId: w.project, userId: w.emp, teamLeadUserId: w.tl, requireTeamLead: true, allocationPercentage: 100, startDate: day(5), plannedReleaseDate: day(30), assignedByUserId: w.hod });
      expect(created.assignment).toBeTruthy();
   });

   it("scope: Team Lead and Development Manager see resources they own/manage; outsiders see nobody", async () => {
      await createAssignment({ projectId: w.project, userId: w.emp, teamLeadUserId: w.tl, requireTeamLead: true, allocationPercentage: 100, startDate: day(-2), plannedReleaseDate: null, assignedByUserId: w.hod });
      const tl = await getLeaveScope(at(w.tl, { role: { isTopOfHierarchy: false } }));
      expect(tl.relations.get(w.emp)).toBe("TEAM_LEAD");
      const dm = await getLeaveScope(at(w.dm, { role: { isTopOfHierarchy: false } }));
      expect(dm.relations.get(w.emp)).toBe("DEVELOPMENT_MANAGER");
      const other = await getLeaveScope(at(w.mgr2, { role: { isTopOfHierarchy: false } }));
      expect(other.relations.has(w.emp)).toBe(false);
      expect((await getLeaveScope(at(w.hod, { role: { isTopOfHierarchy: true } }))).orgWide).toBe(true);
   });
});
