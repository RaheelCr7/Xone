import { userRef } from "@/lib/selects";
import { DomainError } from "@/lib/errors";
/**
 * F3 — Leave mutations. Every state change is one transaction: lock, validate, guarded write, audit.
 * The audit row is written inside the transaction, so a failed audit rolls the change back.
 * Free-text reasons are never copied into audit details or notifications.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCapability, isSuperAdmin, type UserWithRole } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { Prisma } from "@/generated/prisma/client";
import {
   assertLeaveTransition, EFFECTIVE_LEAVE_STATUSES, formatCalendarDay, formatLeaveRange, intervalsOverlap, LeaveRuleError,
   localCalendarDay, normalizeLeaveInterval, parseCalendarDay, type LeavePortionValue,
} from "@/lib/leave/leaveRules";
import { canDecideLeave, decideLeaveApprover } from "@/lib/leave/approverCore";
import { checkAllowance, countWorkingDays, yearRange } from "@/lib/leave/workingDays";
import { getLeaveBalances, loadHolidaySet, workingWeekdays } from "@/lib/leave/leaveBalances";
import { authorizeLeaveTargets } from "@/lib/leave/visibility";

export class LeaveError extends DomainError {
   constructor(message: string) { super(message, "LEAVE"); }
}

const REASON_MAX = 1000;
const COMMENT_MAX = 1000;

export interface SubmitLeaveInput {
   leaveTypeId: number;
   startDate: string;
   endDate: string;
   startPortion?: LeavePortionValue;
   endPortion?: LeavePortionValue;
   reason?: string | null;
}

const clean = (value: string | null | undefined, max: number, label: string): string | null => {
   const trimmed = value?.trim() ?? "";
   if (trimmed.length > max) throw new LeaveError(`${label} must be at most ${max} characters.`);
   return trimmed || null;
};

const wrap = <T>(fn: () => Promise<T>): Promise<T> =>
   fn().catch((error) => {
      if (error instanceof LeaveRuleError) throw new LeaveError(error.message);
      const code = typeof error === "object" && error !== null ? (error as { code?: string }).code : undefined;
      if (code === "P2034") throw new LeaveError("That leave request was changed at the same moment. Refresh and try again.");
      throw error;
   });

async function lockRow(tx: Prisma.TransactionClient, table: "User" | "LeaveRequest", id: number): Promise<void> {
   if (table === "User") await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
   else await tx.$queryRaw`SELECT id FROM LeaveRequest WHERE id = ${id} FOR UPDATE`;
}

export async function submitLeave(actor: UserWithRole, input: SubmitLeaveInput): Promise<{ id: number; approverId: number }> {
   const created = await wrap(async () => {
      const interval = normalizeLeaveInterval(input);
      const reason = clean(input.reason, REASON_MAX, "The reason");
      if (interval.endDate.getTime() < localCalendarDay().getTime()) throw new LeaveError("Leave cannot be requested for dates that have already passed.");

      return prisma.$transaction(async (tx) => {
         // Serializes concurrent submissions by the same person so the overlap check cannot be raced.
         await lockRow(tx, "User", actor.id);
         const requester = await tx.user.findUnique({ where: { id: actor.id }, select: { id: true, fullName: true, isActive: true, isSuspended: true, reportsTo: { select: { id: true, fullName: true, isActive: true, isSuspended: true } } } });
         if (!requester || !requester.isActive || requester.isSuspended) throw new LeaveError("Only active users can submit leave.");

         const type = await tx.leaveType.findUnique({ where: { id: input.leaveTypeId } });
         if (!type || !type.active) throw new LeaveError("That leave type is not available.");

         const top = await tx.user.findMany({ where: { isActive: true, isSuspended: false, role: { isTopOfHierarchy: true } }, select: userRef });
         const decision = decideLeaveApprover({
            requesterId: requester.id,
            directManager: requester.reportsTo ? { userId: requester.reportsTo.id, fullName: requester.reportsTo.fullName, active: requester.reportsTo.isActive && !requester.reportsTo.isSuspended } : null,
            topOfHierarchy: top.map((person) => ({ userId: person.id, fullName: person.fullName, active: true })),
         });
         if (decision.status === "UNRESOLVED") throw new LeaveError(decision.message);

         const existing = await tx.leaveRequest.findMany({
            where: { userId: actor.id, status: { in: EFFECTIVE_LEAVE_STATUSES }, startDate: { lte: interval.endDate }, endDate: { gte: interval.startDate } },
            select: { startDate: true, endDate: true, startPortion: true, endPortion: true },
         });
         if (existing.some((other) => intervalsOverlap(interval, other))) {
            throw new LeaveError("You already have pending or approved leave that overlaps these dates.");
         }

         // Working days: a request that only covers weekends/holidays costs nothing and is refused; types with an annual
         // allowance are checked per calendar year (the lock above serializes this person's requests, so it cannot be raced).
         const holidays = await loadHolidaySet(new Date(Date.UTC(interval.startDate.getUTCFullYear(), 0, 1)), new Date(Date.UTC(interval.endDate.getUTCFullYear(), 11, 31)));
         const weekdays = workingWeekdays();
         if (countWorkingDays(interval, holidays, weekdays) === 0) throw new LeaveError("Those dates fall on weekends or company holidays, so there is nothing to request.");
         if (type.annualAllowanceDays != null) {
            for (let year = interval.startDate.getUTCFullYear(); year <= interval.endDate.getUTCFullYear(); year++) {
               const requested = countWorkingDays(interval, holidays, weekdays, yearRange(year));
               if (requested === 0) continue;
               const balance = (await getLeaveBalances(actor.id, year, tx)).find((row) => row.leaveTypeId === type.id);
               const check = checkAllowance({ allowance: type.annualAllowanceDays, used: balance?.used ?? 0, pending: balance?.pending ?? 0, requested, year, typeName: type.name });
               if (!check.ok) throw new LeaveError(check.message ?? "This request exceeds your allowance.");
            }
         }

         const request = await tx.leaveRequest.create({
            data: {
               userId: actor.id, leaveTypeId: type.id, ...interval, reason,
               approverId: decision.approverId, approverSource: decision.source,
            },
         });
         await writeOperationalAudit(tx, {
            category: "USER", actorId: actor.id, action: "LEAVE_SUBMITTED", targetUserId: actor.id,
            details: `Leave request #${request.id} (${type.name}) ${formatLeaveRange(interval)}; approver #${decision.approverId} (${decision.source}).`,
         });
         return { id: request.id, approverId: decision.approverId, typeName: type.name, range: formatLeaveRange(interval), name: requester.fullName };
      }, { isolationLevel: "Serializable" });
   });

   const approver = await prisma.user.findUnique({ where: { id: created.approverId }, select: { email: true } });
   await notify("LEAVE_REQUESTED", {
      userId: created.approverId, to: approver?.email,
      subject: `Leave request from ${created.name}`,
      text: `${created.name} requested ${created.typeName}: ${created.range}.`,
      link: "/leave/approvals", idempotencyKey: `leave-requested:${created.id}`,
   });
   return { id: created.id, approverId: created.approverId };
}

export async function decideLeave(actor: UserWithRole, leaveRequestId: number, decision: "APPROVED" | "REJECTED", comment?: string | null): Promise<void> {
   const note = clean(comment, COMMENT_MAX, "The comment");
   if (decision === "REJECTED" && !note) throw new LeaveError("A reason is required to reject a leave request.");

   const done = await wrap(() => prisma.$transaction(async (tx) => {
      await lockRow(tx, "LeaveRequest", leaveRequestId);
      const request = await tx.leaveRequest.findUnique({ where: { id: leaveRequestId }, include: { leaveType: { select: { name: true } }, user: { select: { fullName: true, email: true } } } });
      if (!request) throw new LeaveError("Leave request not found.");
      if (!canDecideLeave({ actorId: actor.id, requesterId: request.userId, approverId: request.approverId })) throw new LeaveError("You are not the approver for this leave request.");
      const approverUser = await tx.user.findUnique({ where: { id: actor.id }, select: { isActive: true, isSuspended: true } });
      if (!approverUser?.isActive || approverUser.isSuspended) throw new LeaveError("Your account cannot decide leave requests.");
      assertLeaveTransition(request.status, decision);

      const now = new Date();
      const guarded = await tx.leaveRequest.updateMany({
         where: { id: request.id, status: "PENDING" },
         data: { status: decision, decidedAt: now, decidedById: actor.id, decisionComment: note },
      });
      if (guarded.count !== 1) throw new LeaveError("This leave request has already been decided or cancelled.");
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: actor.id, action: decision === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED", targetUserId: request.userId,
         details: `Leave request #${request.id} (${request.leaveType.name}) ${formatLeaveRange(request)}.`,
      });
      return { userId: request.userId, email: request.user.email, typeName: request.leaveType.name, range: formatLeaveRange(request) };
   }, { isolationLevel: "Serializable" }));

   await notify("LEAVE_DECIDED", {
      userId: done.userId, to: done.email,
      subject: `Your ${done.typeName} request was ${decision === "APPROVED" ? "approved" : "rejected"}`,
      text: `Your ${done.typeName} request (${done.range}) was ${decision === "APPROVED" ? "approved" : "rejected"}.`,
      link: "/leave", idempotencyKey: `leave-decided:${leaveRequestId}`,
   });
}

export async function cancelLeave(actor: UserWithRole, leaveRequestId: number): Promise<void> {
   const done = await wrap(() => prisma.$transaction(async (tx) => {
      await lockRow(tx, "LeaveRequest", leaveRequestId);
      const request = await tx.leaveRequest.findUnique({ where: { id: leaveRequestId }, include: { leaveType: { select: { name: true } }, user: { select: { fullName: true, email: true } }, approver: { select: { email: true } } } });
      if (!request) throw new LeaveError("Leave request not found.");
      // Someone else's leave can only be cancelled by a leave manager who may see that person.
      const onBehalf = request.userId !== actor.id;
      if (onBehalf && !(canManageLeave(actor) && (await authorizeLeaveTargets(actor, [request.userId])).length > 0)) throw new LeaveError("Leave request not found.");
      assertLeaveTransition(request.status, "CANCELLED");
      if (request.status === "APPROVED" && request.endDate.getTime() < localCalendarDay().getTime()) {
         throw new LeaveError("Leave that has already taken place cannot be cancelled.");
      }
      const guarded = await tx.leaveRequest.updateMany({
         where: { id: request.id, status: request.status },
         data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: actor.id },
      });
      if (guarded.count !== 1) throw new LeaveError("This leave request was just decided or cancelled. Refresh and try again.");
      await writeOperationalAudit(tx, {
         category: onBehalf ? "ADMIN" : "USER", actorId: actor.id, action: "LEAVE_CANCELLED", targetUserId: request.userId,
         details: `Leave request #${request.id} (${request.leaveType.name}) ${formatLeaveRange(request)} cancelled from ${request.status}${onBehalf ? " by a leave manager" : ""}.`,
      });
      return { onBehalf, requesterId: request.userId, requesterEmail: request.user.email, wasApproved: request.status === "APPROVED", approverId: request.approverId, approverEmail: request.approver?.email, name: request.user.fullName, typeName: request.leaveType.name, range: formatLeaveRange(request) };
   }, { isolationLevel: "Serializable" }));

   if (done.onBehalf) {
      // Cancelled for them: the person whose leave it was is told, not the approver (who may be the actor).
      await notify("LEAVE_CANCELLED", {
         userId: done.requesterId, to: done.requesterEmail,
         subject: `Your ${done.typeName} was cancelled`,
         text: `${done.typeName} recorded for you (${done.range}) was cancelled by ${actor.fullName}.`,
         link: "/leave", idempotencyKey: `leave-cancelled:${leaveRequestId}`,
      });
   } else if (done.wasApproved && done.approverId) {
      await notify("LEAVE_CANCELLED", {
         userId: done.approverId, to: done.approverEmail,
         subject: `${done.name} cancelled approved leave`,
         text: `${done.name} cancelled ${done.typeName} that you approved: ${done.range}.`,
         link: "/leave/approvals", idempotencyKey: `leave-cancelled:${leaveRequestId}`,
      });
   }
}

// ─── Leave recorded on someone's behalf ───

/** Super Admin always; otherwise the `canManageLeave` permission on the person's staff role. */
export const canManageLeave = (actor: UserWithRole): boolean => hasCapability(actor, "canManageLeave");

export interface RecordLeaveInput extends SubmitLeaveInput {
   /** The person being put on leave. */
   userId: number;
}

/**
 * Puts another person on leave as already APPROVED, with no approval workflow: for maternity and other long leave,
 * or when HR records leave that an employee cannot request themselves. The actor becomes the approver of record, so
 * they (and the employee) may read the note; everyone else sees type and dates only. Past dates are allowed, because
 * leave is often recorded after it has started. Overlap, working-day and allowance rules are the same as a request.
 * Availability changes immediately wherever approved leave is read.
 */
export async function recordLeaveForUser(actor: UserWithRole, input: RecordLeaveInput): Promise<{ id: number }> {
   if (!canManageLeave(actor)) throw new LeaveError("You do not have permission to record leave for other people.");
   if (input.userId === actor.id && !isSuperAdmin(actor)) throw new LeaveError("Request your own leave from My Leave so your manager can approve it.");
   if ((await authorizeLeaveTargets(actor, [input.userId])).length === 0) throw new LeaveError("That person is outside your leave visibility.");

   const created = await wrap(async () => {
      const interval = normalizeLeaveInterval(input);
      const note = clean(input.reason, REASON_MAX, "The note");

      return prisma.$transaction(async (tx) => {
         await lockRow(tx, "User", input.userId);
         const target = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, fullName: true, email: true, isActive: true } });
         if (!target || !target.isActive) throw new LeaveError("Leave can only be recorded for an active employee.");

         const type = await tx.leaveType.findUnique({ where: { id: input.leaveTypeId } });
         if (!type || !type.active) throw new LeaveError("That leave type is not available.");

         const existing = await tx.leaveRequest.findMany({
            where: { userId: target.id, status: { in: EFFECTIVE_LEAVE_STATUSES }, startDate: { lte: interval.endDate }, endDate: { gte: interval.startDate } },
            select: { startDate: true, endDate: true, startPortion: true, endPortion: true },
         });
         if (existing.some((other) => intervalsOverlap(interval, other))) {
            throw new LeaveError(`${target.fullName} already has pending or approved leave that overlaps these dates.`);
         }

         const holidays = await loadHolidaySet(new Date(Date.UTC(interval.startDate.getUTCFullYear(), 0, 1)), new Date(Date.UTC(interval.endDate.getUTCFullYear(), 11, 31)));
         const weekdays = workingWeekdays();
         if (countWorkingDays(interval, holidays, weekdays) === 0) throw new LeaveError("Those dates fall on weekends or company holidays, so there is nothing to record.");
         if (type.annualAllowanceDays != null) {
            for (let year = interval.startDate.getUTCFullYear(); year <= interval.endDate.getUTCFullYear(); year++) {
               const requested = countWorkingDays(interval, holidays, weekdays, yearRange(year));
               if (requested === 0) continue;
               const balance = (await getLeaveBalances(target.id, year, tx)).find((row) => row.leaveTypeId === type.id);
               const check = checkAllowance({ allowance: type.annualAllowanceDays, used: balance?.used ?? 0, pending: balance?.pending ?? 0, requested, year, typeName: type.name });
               if (!check.ok) throw new LeaveError(check.message ?? `This exceeds ${target.fullName}'s allowance.`);
            }
         }

         const now = new Date();
         const request = await tx.leaveRequest.create({
            data: {
               userId: target.id, leaveTypeId: type.id, ...interval, reason: note,
               status: "APPROVED", approverId: actor.id, approverSource: "LEAVE_MANAGER",
               decidedAt: now, decidedById: actor.id,
            },
         });
         await writeOperationalAudit(tx, {
            category: "ADMIN", actorId: actor.id, action: "LEAVE_RECORDED", targetUserId: target.id,
            details: `Leave request #${request.id} (${type.name}) ${formatLeaveRange(interval)} recorded as approved for ${target.fullName}.`,
         });
         return { id: request.id, userId: target.id, email: target.email, typeName: type.name, range: formatLeaveRange(interval) };
      }, { isolationLevel: "Serializable" });
   });

   await notify("LEAVE_DECIDED", {
      userId: created.userId, to: created.email,
      subject: `${created.typeName} recorded for you`,
      text: `${actor.fullName} recorded ${created.typeName} for you: ${created.range}. It is approved and your availability is updated.`,
      link: "/leave", idempotencyKey: `leave-recorded:${created.id}`,
   });
   return { id: created.id };
}

// ─── Leave types (admin) ───

export interface LeaveTypeInput { code: string; name: string; paid: boolean; displayOrder: number; annualAllowanceDays?: number | null }

function validateType(input: LeaveTypeInput): LeaveTypeInput {
   const code = input.code.trim().toUpperCase();
   const name = input.name.trim();
   if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) throw new LeaveError("Code must be 2–32 characters: capital letters, digits or underscores, starting with a letter.");
   if (name.length < 2 || name.length > 80) throw new LeaveError("Name must be 2–80 characters.");
   if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 9999) throw new LeaveError("Display order must be a whole number from 0 to 9999.");
   const allowance = input.annualAllowanceDays ?? null;
   if (allowance !== null && (!Number.isInteger(allowance) || allowance < 0 || allowance > 366)) throw new LeaveError("The annual allowance must be a whole number of working days from 0 to 366, or empty for no limit.");
   return { code, name, paid: input.paid, displayOrder: input.displayOrder, annualAllowanceDays: allowance };
}

const requireTypeAdmin = (actor: UserWithRole) => {
   if (!hasCapability(actor, "canManageLeaveTypes")) throw new LeaveError("You do not have permission to manage leave types.");
};

const uniqueGuard = (error: unknown): never => {
   if (typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002") throw new LeaveError("A leave type with that code or name already exists.");
   throw error;
};

export async function createLeaveType(actor: UserWithRole, input: LeaveTypeInput): Promise<number> {
   requireTypeAdmin(actor);
   const data = validateType(input);
   try {
      return await prisma.$transaction(async (tx) => {
         const type = await tx.leaveType.create({ data });
         await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "LEAVE_TYPE_CREATED", details: `Leave type ${type.code} (${type.name}) created.` });
         return type.id;
      });
   } catch (error) { return uniqueGuard(error); }
}

export async function updateLeaveType(actor: UserWithRole, id: number, input: LeaveTypeInput): Promise<void> {
   requireTypeAdmin(actor);
   const data = validateType(input);
   try {
      await prisma.$transaction(async (tx) => {
         const before = await tx.leaveType.findUnique({ where: { id } });
         if (!before) throw new LeaveError("Leave type not found.");
         await tx.leaveType.update({ where: { id }, data });
         await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "LEAVE_TYPE_UPDATED", details: `Leave type ${before.code}: "${before.name}"/${before.paid ? "paid" : "unpaid"} -> "${data.name}"/${data.paid ? "paid" : "unpaid"}, code ${data.code}.` });
      });
   } catch (error) { uniqueGuard(error); }
}

export async function setLeaveTypeActive(actor: UserWithRole, id: number, active: boolean): Promise<void> {
   requireTypeAdmin(actor);
   await prisma.$transaction(async (tx) => {
      const before = await tx.leaveType.findUnique({ where: { id } });
      if (!before) throw new LeaveError("Leave type not found.");
      if (before.active === active) return;
      await tx.leaveType.update({ where: { id }, data: { active } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: active ? "LEAVE_TYPE_ACTIVATED" : "LEAVE_TYPE_DEACTIVATED", details: `Leave type ${before.code} (${before.name}) ${active ? "activated" : "deactivated"}.` });
   });
}

// ─── Company holidays (admin) ───

export async function addHoliday(actor: UserWithRole, input: { date: string; name: string }): Promise<void> {
   requireTypeAdmin(actor);
   const date = wrapRule(() => parseCalendarDay(input.date));
   const name = input.name.trim();
   if (name.length < 2 || name.length > 80) throw new LeaveError("Give the holiday a name of 2–80 characters.");
   try {
      await prisma.$transaction(async (tx) => {
         await tx.holiday.create({ data: { date, name } });
         await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "HOLIDAY_ADDED", details: `Holiday "${name}" on ${formatCalendarDay(date)} added.` });
      });
   } catch (error) {
      if (typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002") throw new LeaveError("That date is already a holiday.");
      throw error;
   }
}

export async function removeHoliday(actor: UserWithRole, id: number): Promise<void> {
   requireTypeAdmin(actor);
   await prisma.$transaction(async (tx) => {
      const holiday = await tx.holiday.findUnique({ where: { id } });
      if (!holiday) throw new LeaveError("Holiday not found.");
      await tx.holiday.delete({ where: { id } });
      await writeOperationalAudit(tx, { category: "ADMIN", actorId: actor.id, action: "HOLIDAY_REMOVED", details: `Holiday "${holiday.name}" on ${formatCalendarDay(holiday.date)} removed.` });
   });
}

function wrapRule<T>(fn: () => T): T {
   try { return fn(); } catch (error) { if (error instanceof LeaveRuleError) throw new LeaveError(error.message); throw error; }
}

// ─── Approver handover ───

/**
 * Hands a PENDING request to another approver. Allowed for the current approver (delegating) and for a leave
 * administrator (when the approver is away or has left). The new approver must be active and never the requester.
 */
export async function reassignLeaveApprover(actor: UserWithRole, leaveRequestId: number, newApproverId: number): Promise<void> {
   const done = await wrap(() => prisma.$transaction(async (tx) => {
      await lockRow(tx, "LeaveRequest", leaveRequestId);
      const request = await tx.leaveRequest.findUnique({ where: { id: leaveRequestId }, include: { leaveType: { select: { name: true } }, user: { select: { fullName: true } } } });
      if (!request) throw new LeaveError("Leave request not found.");
      const isAdmin = hasCapability(actor, "canManageLeaveTypes");
      if (!isAdmin && request.approverId !== actor.id) throw new LeaveError("Only the current approver or a leave administrator can hand this request to someone else.");
      if (request.status !== "PENDING") throw new LeaveError("Only a pending request can be reassigned.");
      if (newApproverId === request.userId) throw new LeaveError("A person cannot approve their own leave.");
      if (newApproverId === request.approverId) throw new LeaveError("That person is already the approver.");
      const next = await tx.user.findUnique({ where: { id: newApproverId }, select: { id: true, fullName: true, email: true, isActive: true, isSuspended: true } });
      if (!next || !next.isActive || next.isSuspended) throw new LeaveError("Choose an active user as the new approver.");
      const guarded = await tx.leaveRequest.updateMany({ where: { id: request.id, status: "PENDING", approverId: request.approverId }, data: { approverId: next.id, approverSource: "REASSIGNED" } });
      if (guarded.count !== 1) throw new LeaveError("This request was just decided or reassigned. Refresh and try again.");
      await writeOperationalAudit(tx, {
         category: "ADMIN", actorId: actor.id, action: "LEAVE_APPROVER_REASSIGNED", targetUserId: request.userId,
         details: `Leave request #${request.id} (${request.leaveType.name}) ${formatLeaveRange(request)}: approver #${request.approverId ?? "none"} -> #${next.id}.`,
      });
      return { next, name: request.user.fullName, typeName: request.leaveType.name, range: formatLeaveRange(request) };
   }, { isolationLevel: "Serializable" }));
   await notify("LEAVE_REQUESTED", {
      userId: done.next.id, to: done.next.email,
      subject: `Leave request from ${done.name}`,
      text: `${done.name} requested ${done.typeName}: ${done.range}. It was handed to you for a decision.`,
      link: "/leave/approvals", idempotencyKey: `leave-reassigned:${leaveRequestId}:${done.next.id}`,
   });
}
