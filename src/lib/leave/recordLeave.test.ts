import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { prismaCalls } from "@/test/prismaMock";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[]; superAdmin?: boolean }, capability: string) => user.superAdmin === true || user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/leave/visibility", () => ({ authorizeLeaveTargets: vi.fn(async () => [] as number[]) }));
vi.mock("@/lib/leave/leaveBalances", () => ({
   loadHolidaySet: vi.fn(async () => new Set<string>()),
   workingWeekdays: vi.fn(() => [1, 2, 3, 4, 5]),
   getLeaveBalances: vi.fn(async () => []),
}));

import { cancelLeave, canManageLeave, LeaveError, recordLeaveForUser } from "@/lib/leave/leaveService";
import { authorizeLeaveTargets } from "@/lib/leave/visibility";
import { notify } from "@/lib/email";

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as Record<string, Record<string, Mock>> & { $transaction: Mock; $queryRaw: Mock };

const as = (id: number, extra: object = {}) => ({ id, fullName: `User ${id}`, role: { isTopOfHierarchy: false }, ...extra }) as unknown as UserWithRole;
const superAdmin = as(1, { superAdmin: true });
const manager = as(2, { caps: ["canManageLeave"] });
const nobody = as(3, { caps: ["canViewAllLeave", "canManageLeaveTypes"] });

const employee = { id: 10, fullName: "Ayesha Khan", email: "ayesha@example.test", isActive: true };
const maternity = { id: 6, code: "MATERNITY", name: "Maternity Leave", active: true, annualAllowanceDays: null };
const longLeave = { userId: 10, leaveTypeId: 6, startDate: "2026-11-02", endDate: "2027-04-30" };

beforeEach(() => {
   vi.clearAllMocks();
   db.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma));
   db.user.findUnique.mockResolvedValue(employee);
   db.leaveType.findUnique.mockResolvedValue(maternity);
   db.leaveRequest.findMany.mockResolvedValue([]);
   db.leaveRequest.create.mockImplementation(async ({ data }: { data: object }) => ({ id: 77, ...data }));
   vi.mocked(authorizeLeaveTargets).mockResolvedValue([10]);
});

describe("canManageLeave", () => {
   it("is granted to Super Admin and to the canManageLeave permission only", () => {
      expect(canManageLeave(superAdmin)).toBe(true);
      expect(canManageLeave(manager)).toBe(true);
      expect(canManageLeave(nobody)).toBe(false);
   });
});

describe("recordLeaveForUser", () => {
   it("refuses anyone without the permission before touching the database", async () => {
      await expect(recordLeaveForUser(nobody, longLeave)).rejects.toThrow(/permission to record leave/);
      expect(prismaCalls()).toEqual([]);
      expect(authorizeLeaveTargets).not.toHaveBeenCalled();
   });

   it("refuses people outside the actor's leave visibility", async () => {
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([]);
      await expect(recordLeaveForUser(manager, longLeave)).rejects.toThrow(/outside your leave visibility/);
      expect(prismaCalls()).toEqual([]);
   });

   it("sends a leave manager to My Leave for their own leave, but lets a Super Admin record their own", async () => {
      await expect(recordLeaveForUser(manager, { ...longLeave, userId: manager.id })).rejects.toThrow(/My Leave/);
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([superAdmin.id]);
      db.user.findUnique.mockResolvedValue({ ...employee, id: superAdmin.id });
      await expect(recordLeaveForUser(superAdmin, { ...longLeave, userId: superAdmin.id })).resolves.toEqual({ id: 77 });
   });

   it("records months of maternity leave as approved at once, with the actor as approver of record, audited and notified", async () => {
      const result = await recordLeaveForUser(superAdmin, { ...longLeave, reason: "  Maternity, confirmed by HR  " });
      expect(result).toEqual({ id: 77 });

      const { data } = db.leaveRequest.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(data).toMatchObject({ userId: 10, leaveTypeId: 6, status: "APPROVED", approverId: 1, approverSource: "LEAVE_MANAGER", decidedById: 1, reason: "Maternity, confirmed by HR" });
      expect(data.startDate).toEqual(new Date("2026-11-02T00:00:00.000Z"));
      expect(data.endDate).toEqual(new Date("2027-04-30T00:00:00.000Z"));
      expect(data.decidedAt).toBeInstanceOf(Date);

      const audit = db.auditLog.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(audit.data).toMatchObject({ category: "ADMIN", action: "LEAVE_RECORDED", actorId: 1, targetUserId: 10 });
      expect(String(audit.data.details)).toContain("Maternity Leave");
      expect(String(audit.data.details)).not.toContain("confirmed by HR");

      expect(notify).toHaveBeenCalledWith("LEAVE_DECIDED", expect.objectContaining({ userId: 10, to: employee.email, idempotencyKey: "leave-recorded:77" }));
      expect(JSON.stringify(vi.mocked(notify).mock.calls)).not.toContain("confirmed by HR");
      expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
   });

   it("allows leave that has already started (recorded after the fact)", async () => {
      await expect(recordLeaveForUser(manager, { userId: 10, leaveTypeId: 6, startDate: "2020-01-06", endDate: "2020-01-10" })).resolves.toEqual({ id: 77 });
   });

   it("keeps the shared leave rules: no overlap, a real range, a working day inside it", async () => {
      db.leaveRequest.findMany.mockResolvedValue([{ startDate: new Date("2026-12-01T00:00:00Z"), endDate: new Date("2026-12-01T00:00:00Z"), startPortion: "FULL_DAY", endPortion: "FULL_DAY" }]);
      await expect(recordLeaveForUser(manager, longLeave)).rejects.toThrow(/already has pending or approved leave/);
      expect(db.leaveRequest.create).not.toHaveBeenCalled();

      db.leaveRequest.findMany.mockResolvedValue([]);
      await expect(recordLeaveForUser(manager, { ...longLeave, endDate: "2026-10-30" })).rejects.toThrow(LeaveError);
      await expect(recordLeaveForUser(manager, { ...longLeave, startDate: "2026-11-07", endDate: "2026-11-08" })).rejects.toThrow(/weekends or company holidays/);
      await expect(recordLeaveForUser(manager, { ...longLeave, endDate: "2028-01-01" })).rejects.toThrow(/more than 366 days/);
   });

   it("refuses removed employees and inactive leave types", async () => {
      db.user.findUnique.mockResolvedValue({ ...employee, isActive: false });
      await expect(recordLeaveForUser(manager, longLeave)).rejects.toThrow(/active employee/);
      db.user.findUnique.mockResolvedValue(employee);
      db.leaveType.findUnique.mockResolvedValue({ ...maternity, active: false });
      await expect(recordLeaveForUser(manager, longLeave)).rejects.toThrow(/not available/);
      expect(db.leaveRequest.create).not.toHaveBeenCalled();
   });
});

describe("cancelLeave on someone's behalf", () => {
   const approved = {
      id: 77, userId: 10, status: "APPROVED", approverId: 1, startDate: new Date("2099-01-04T00:00:00Z"), endDate: new Date("2099-01-08T00:00:00Z"),
      startPortion: "FULL_DAY", endPortion: "FULL_DAY", leaveType: { name: "Maternity Leave" }, user: { fullName: "Ayesha Khan", email: employee.email }, approver: { email: "boss@example.test" },
   };
   beforeEach(() => {
      db.leaveRequest.findUnique.mockResolvedValue(approved);
      db.leaveRequest.updateMany.mockResolvedValue({ count: 1 });
   });

   it("lets a leave manager cancel it, audits as an admin action and tells the employee", async () => {
      await cancelLeave(manager, 77);
      expect(db.leaveRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "CANCELLED", cancelledById: 2 }) }));
      const audit = db.auditLog.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(audit.data).toMatchObject({ category: "ADMIN", action: "LEAVE_CANCELLED", actorId: 2, targetUserId: 10 });
      expect(notify).toHaveBeenCalledWith("LEAVE_CANCELLED", expect.objectContaining({ userId: 10, to: employee.email }));
   });

   it("hides someone else's leave from people without the permission or visibility", async () => {
      await expect(cancelLeave(nobody, 77)).rejects.toThrow(/not found/);
      vi.mocked(authorizeLeaveTargets).mockResolvedValue([]);
      await expect(cancelLeave(manager, 77)).rejects.toThrow(/not found/);
      expect(db.leaveRequest.updateMany).not.toHaveBeenCalled();
   });

   it("still lets the requester cancel their own leave the usual way", async () => {
      await cancelLeave(as(10), 77);
      const audit = db.auditLog.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(audit.data).toMatchObject({ category: "USER", actorId: 10, targetUserId: 10 });
      expect(notify).toHaveBeenCalledWith("LEAVE_CANCELLED", expect.objectContaining({ userId: 1, to: "boss@example.test" }));
   });
});
