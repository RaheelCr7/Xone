import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn(() => false),
}));

import { notify } from "@/lib/email";
import { addHoliday, decideLeave, reassignLeaveApprover, removeHoliday, submitLeave, updateLeaveType } from "@/lib/leave/leaveService";
import { getLeaveBalances } from "@/lib/leave/leaveBalances";
import { addCalendarDays, formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";

const D = (n: number) => formatCalendarDay(addCalendarDays(localCalendarDay(), n));
const as = (id: number, caps: string[] = []) => ({ id, caps }) as unknown as UserWithRole;

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

let hod: number, mgr: number, mgr2: number, emp: number, away: number, annual: number;
const admin = () => as(hod, ["canManageLeaveTypes"]);

beforeEach(async () => {
   await resetDatabase();
   vi.mocked(notify).mockClear();
   const role = async (name: string, top = false) => (await prisma.role.create({ data: { name, isTopOfHierarchy: top } })).id;
   const [rHod, rDev] = await Promise.all([role("HOD", true), role("Dev")]);
   const user = (username: string, roleId: number, reportsToId: number | null = null) => prisma.user.create({ data: { username, fullName: username, email: `${username}@x.test`, passwordHash: "x", roleId, reportsToId } }).then((row) => row.id);
   hod = await user("hod", rHod); mgr = await user("mgr", rDev, hod); mgr2 = await user("mgr2", rDev, hod); emp = await user("emp", rDev, mgr); away = await user("away", rDev, hod);
   annual = (await prisma.leaveType.create({ data: { code: "ANNUAL", name: "Annual", annualAllowanceDays: 5 } })).id;
});

describe("real MySQL: annual allowance, weekends and holidays", () => {
   it("refuses a request over the annual allowance with an exact message, and allows one that fits", async () => {
      await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(1), endDate: D(3) });            // 3 days (all weekdays count in tests)
      await expect(submitLeave(as(emp), { leaveTypeId: annual, startDate: D(10), endDate: D(12) })).rejects.toThrow(/uses 3 working days of Annual, but only 2 of your 5-day/);
      await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(10), endDate: D(11) });          // exactly the 2 left
      const balance = (await getLeaveBalances(emp, new Date().getFullYear()))[0];
      expect(balance).toMatchObject({ allowance: 5, used: 0, pending: 5, left: 0 });
   });

   it("approved days count as used; a rejected or cancelled request gives the days back", async () => {
      const first = await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(1), endDate: D(3) });
      await decideLeave(as(mgr), first.id, "APPROVED");
      expect((await getLeaveBalances(emp, new Date().getFullYear()))[0]).toMatchObject({ used: 3, pending: 0, left: 2 });
      const second = await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(10), endDate: D(11) });
      await decideLeave(as(mgr), second.id, "REJECTED", "no");
      expect((await getLeaveBalances(emp, new Date().getFullYear()))[0]).toMatchObject({ used: 3, pending: 0, left: 2 });
   });

   it("a holiday inside the range is not charged, and a weekend/holiday-only request is refused", async () => {
      process.env.WORKING_DAYS = "1,2,3,4,5";
      try {
         const monday = addCalendarDays(localCalendarDay(), (8 - localCalendarDay().getUTCDay()) % 7 || 7);       // next Monday
         const iso = (n: number) => formatCalendarDay(addCalendarDays(monday, n));
         await addHoliday(admin(), { date: iso(1), name: "Founders Day" });                                    // Tuesday
         await submitLeave(as(emp), { leaveTypeId: annual, startDate: iso(0), endDate: iso(2) });               // Mon..Wed = 2 charged days
         expect((await getLeaveBalances(emp, monday.getUTCFullYear()))[0].pending).toBe(2);
         await expect(submitLeave(as(away), { leaveTypeId: annual, startDate: iso(5), endDate: iso(6) })).rejects.toThrow(/weekends or company holidays/);   // Sat..Sun
         await expect(submitLeave(as(away), { leaveTypeId: annual, startDate: iso(1), endDate: iso(1) })).rejects.toThrow(/weekends or company holidays/);   // the holiday
      } finally { process.env.WORKING_DAYS = "1,2,3,4,5,6,7"; }
   });

   it("holidays are admin-only, unique per date and audited", async () => {
      await expect(addHoliday(as(emp), { date: D(30), name: "Nope" })).rejects.toThrow(/permission/);
      await addHoliday(admin(), { date: D(30), name: "Eid" });
      await expect(addHoliday(admin(), { date: D(30), name: "Eid again" })).rejects.toThrow(/already a holiday/);
      const holiday = await prisma.holiday.findFirstOrThrow();
      await removeHoliday(admin(), holiday.id);
      expect((await prisma.auditLog.findMany({ where: { action: { startsWith: "HOLIDAY_" } }, orderBy: { id: "asc" } })).map((row) => row.action)).toEqual(["HOLIDAY_ADDED", "HOLIDAY_REMOVED"]);
   });

   it("the allowance is set through the leave type and validated", async () => {
      await expect(updateLeaveType(admin(), annual, { code: "ANNUAL", name: "Annual", paid: true, displayOrder: 0, annualAllowanceDays: -3 })).rejects.toThrow(/whole number/);
      await updateLeaveType(admin(), annual, { code: "ANNUAL", name: "Annual", paid: true, displayOrder: 0, annualAllowanceDays: null });
      await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(1), endDate: D(20) });                    // no limit any more
   });
});

describe("real MySQL: approver handover", () => {
   it("the approver can delegate a pending request; the new approver decides it; the audit and notification exist", async () => {
      const { id } = await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(1), endDate: D(1) });
      vi.mocked(notify).mockClear();
      await reassignLeaveApprover(as(mgr), id, mgr2);
      expect(await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({ approverId: mgr2, approverSource: "REASSIGNED", status: "PENDING" });
      expect(vi.mocked(notify).mock.calls[0][1].userId).toBe(mgr2);
      await expect(decideLeave(as(mgr), id, "APPROVED")).rejects.toThrow(/not the approver/);
      await decideLeave(as(mgr2), id, "APPROVED");
      expect((await prisma.auditLog.findMany({ where: { action: "LEAVE_APPROVER_REASSIGNED" } }))).toHaveLength(1);
   });

   it("a leave administrator can rescue a request stuck with a departed approver; strangers cannot; rules hold", async () => {
      const { id } = await submitLeave(as(emp), { leaveTypeId: annual, startDate: D(1), endDate: D(1) });
      await prisma.user.update({ where: { id: mgr }, data: { isActive: false } });
      await expect(reassignLeaveApprover(as(away), id, mgr2)).rejects.toThrow(/current approver or a leave administrator/);
      await expect(reassignLeaveApprover(admin(), id, emp)).rejects.toThrow(/own leave/);
      await prisma.user.update({ where: { id: mgr2 }, data: { isActive: false } });
      await expect(reassignLeaveApprover(admin(), id, mgr2)).rejects.toThrow(/active user/);
      await prisma.user.update({ where: { id: mgr2 }, data: { isActive: true } });
      await reassignLeaveApprover(admin(), id, mgr2);
      await decideLeave(as(mgr2), id, "APPROVED");
      await expect(reassignLeaveApprover(admin(), id, hod)).rejects.toThrow(/pending/);
   });
});
