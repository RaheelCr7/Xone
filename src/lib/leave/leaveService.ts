/**
 * F3 — Leave mutations. Every state change is one transaction: lock, validate, guarded write, audit.
 * The audit row is written inside the transaction, so a failed audit rolls the change back.
 * Free-text reasons are never copied into audit details or notifications.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { notify } from "@/lib/email";
import type { Prisma } from "@/generated/prisma/client";
import {
   assertLeaveTransition, EFFECTIVE_LEAVE_STATUSES, formatCalendarDay, formatLeaveRange, intervalsOverlap, LeaveRuleError,
   localCalendarDay, normalizeLeaveInterval, type LeavePortionValue,
} from "@/lib/leave/leaveRules";
import { canDecideLeave, decideLeaveApprover } from "@/lib/leave/approverCore";

export class LeaveError extends Error {}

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

         const top = await tx.user.findMany({ where: { isActive: true, isSuspended: false, role: { isTopOfHierarchy: true } }, select: { id: true, fullName: true } });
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
      const request = await tx.leaveRequest.findUnique({ where: { id: leaveRequestId }, include: { leaveType: { select: { name: true } }, user: { select: { fullName: true } }, approver: { select: { email: true } } } });
      if (!request || request.userId !== actor.id) throw new LeaveError("Leave request not found.");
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
         category: "USER", actorId: actor.id, action: "LEAVE_CANCELLED", targetUserId: actor.id,
         details: `Leave request #${request.id} (${request.leaveType.name}) ${formatLeaveRange(request)} cancelled from ${request.status}.`,
      });
      return { wasApproved: request.status === "APPROVED", approverId: request.approverId, approverEmail: request.approver?.email, name: request.user.fullName, typeName: request.leaveType.name, range: formatLeaveRange(request) };
   }, { isolationLevel: "Serializable" }));

   if (done.wasApproved && done.approverId) {
      await notify("LEAVE_CANCELLED", {
         userId: done.approverId, to: done.approverEmail,
         subject: `${done.name} cancelled approved leave`,
         text: `${done.name} cancelled ${done.typeName} that you approved: ${done.range}.`,
         link: "/leave/approvals", idempotencyKey: `leave-cancelled:${leaveRequestId}`,
      });
   }
}

// ─── Leave types (admin) ───

export interface LeaveTypeInput { code: string; name: string; paid: boolean; displayOrder: number }

function validateType(input: LeaveTypeInput): LeaveTypeInput {
   const code = input.code.trim().toUpperCase();
   const name = input.name.trim();
   if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) throw new LeaveError("Code must be 2–32 characters: capital letters, digits or underscores, starting with a letter.");
   if (name.length < 2 || name.length > 80) throw new LeaveError("Name must be 2–80 characters.");
   if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 9999) throw new LeaveError("Display order must be a whole number from 0 to 9999.");
   return { code, name, paid: input.paid, displayOrder: input.displayOrder };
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

export { formatCalendarDay };
