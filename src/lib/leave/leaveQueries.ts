/**
 * F3 — leave reads for the UI. Redaction is applied here, once:
 * the free-text `reason` is only ever returned for the requester and the approver.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCapability, type UserWithRole } from "@/lib/auth";
import type { LeavePortionValue, LeaveStatusValue } from "@/lib/leave/leaveRules";
import { canReadLeaveReason, localCalendarDay, addCalendarDays, parseCalendarDay } from "@/lib/leave/leaveRules";
import { authorizeLeaveTargets, getLeaveScope, relationTo } from "@/lib/leave/visibility";
import { resolveUserAvailability, type UserAvailability } from "@/lib/leave/availability";

export interface LeaveRow {
   id: number;
   userId: number;
   userName: string;
   leaveType: string;
   startDate: Date;
   endDate: Date;
   startPortion: LeavePortionValue;
   endPortion: LeavePortionValue;
   status: LeaveStatusValue;
   approverName: string | null;
   decisionComment: string | null;
   decidedAt: Date | null;
   submittedAt: Date;
   /** null unless the viewer is the requester or the approver */
   reason: string | null;
}

const rowInclude = {
   leaveType: { select: { name: true } },
   user: { select: { fullName: true } },
   approver: { select: { fullName: true } },
} as const;

type RawRow = Awaited<ReturnType<typeof prisma.leaveRequest.findMany<{ include: typeof rowInclude }>>>[number];

function toRow(raw: RawRow, viewerId: number): LeaveRow {
   const relation = raw.userId === viewerId ? "SELF" : raw.approverId === viewerId ? "APPROVER" : null;
   return {
      id: raw.id, userId: raw.userId, userName: raw.user.fullName, leaveType: raw.leaveType.name,
      startDate: raw.startDate, endDate: raw.endDate, startPortion: raw.startPortion, endPortion: raw.endPortion,
      status: raw.status, approverName: raw.approver?.fullName ?? null,
      // the decision comment is addressed to the requester; the approver wrote it
      decisionComment: relation ? raw.decisionComment : null,
      decidedAt: raw.decidedAt, submittedAt: raw.submittedAt,
      reason: canReadLeaveReason(relation) ? raw.reason : null,
   };
}

export async function getMyLeave(actor: UserWithRole): Promise<{ requests: LeaveRow[]; availability: UserAvailability }> {
   const [raw, availability] = await Promise.all([
      prisma.leaveRequest.findMany({ where: { userId: actor.id }, include: rowInclude, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200 }),
      resolveUserAvailability(actor.id),
   ]);
   return { requests: raw.map((row) => toRow(row, actor.id)), availability };
}

export async function getApprovalQueue(actor: UserWithRole): Promise<{ pending: LeaveRow[]; recent: LeaveRow[] }> {
   const [pending, recent] = await Promise.all([
      prisma.leaveRequest.findMany({ where: { approverId: actor.id, status: "PENDING" }, include: rowInclude, orderBy: [{ startDate: "asc" }, { id: "asc" }], take: 200 }),
      prisma.leaveRequest.findMany({ where: { approverId: actor.id, status: { not: "PENDING" } }, include: rowInclude, orderBy: { updatedAt: "desc" }, take: 30 }),
   ]);
   return { pending: pending.map((row) => toRow(row, actor.id)), recent: recent.map((row) => toRow(row, actor.id)) };
}

export async function getLeaveRequestForViewer(actor: UserWithRole, id: number): Promise<LeaveRow | null> {
   const raw = await prisma.leaveRequest.findUnique({ where: { id }, include: rowInclude });
   if (!raw) return null;
   if (raw.userId === actor.id || raw.approverId === actor.id) return toRow(raw, actor.id);
   const scope = await getLeaveScope(actor);
   if (!relationTo(scope, raw.userId)) return null;
   return toRow(raw, actor.id);
}

export interface CalendarFilters {
   from?: string;
   to?: string;
   projectId?: number;
   departmentId?: number;
   leaveTypeId?: number;
   status?: LeaveStatusValue;
}

export interface CalendarResult {
   rows: LeaveRow[];
   from: Date;
   to: Date;
   orgWide: boolean;
}

/**
 * Team / organization leave list, limited to what the viewer may see.
 * Others' leave is limited to APPROVED and PENDING; a viewer's own and routed-to-them requests may be any status.
 */
export async function getLeaveCalendar(actor: UserWithRole, filters: CalendarFilters): Promise<CalendarResult> {
   const today = localCalendarDay();
   const from = filters.from ? parseCalendarDay(filters.from) : today;
   const to = filters.to ? parseCalendarDay(filters.to) : addCalendarDays(from, 30);
   const scope = await getLeaveScope(actor);

   const visibility = scope.orgWide ? {} : { OR: [{ userId: { in: [...scope.relations.keys()] } }, { approverId: actor.id }] };
   const rows = await prisma.leaveRequest.findMany({
      where: {
         AND: [
            visibility,
            { startDate: { lte: to }, endDate: { gte: from } },
            filters.leaveTypeId ? { leaveTypeId: filters.leaveTypeId } : {},
            filters.status ? { status: filters.status } : {},
            filters.departmentId ? { user: { departmentId: filters.departmentId } } : {},
            filters.projectId ? { user: { projectAssignments: { some: { projectId: filters.projectId, status: { not: "CANCELLED" } } } } } : {},
         ],
      },
      include: rowInclude,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      take: 500,
   });
   const allowedOthers: LeaveStatusValue[] = ["APPROVED", "PENDING"];
   const visible = rows.filter((row) => row.userId === actor.id || row.approverId === actor.id || allowedOthers.includes(row.status));
   return { rows: visible.map((row) => toRow(row, actor.id)), from, to, orgWide: scope.orgWide };
}

/**
 * One person's whole leave record for a leave manager: null unless the actor holds `canManageLeave` and may see that
 * person. Reasons follow the usual rule (the actor reads only the notes they wrote as the approver of record).
 */
export async function getManagedLeave(actor: UserWithRole, userId: number): Promise<LeaveRow[] | null> {
   if (!hasCapability(actor, "canManageLeave")) return null;
   if ((await authorizeLeaveTargets(actor, [userId])).length === 0) return null;
   const raw = await prisma.leaveRequest.findMany({ where: { userId }, include: rowInclude, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200 });
   return raw.map((row) => toRow(row, actor.id));
}

export async function getActiveLeaveTypes() {
   return prisma.leaveType.findMany({ where: { active: true }, orderBy: [{ displayOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, paid: true } });
}

export async function getAllLeaveTypes() {
   const types = await prisma.leaveType.findMany({ orderBy: [{ displayOrder: "asc" }, { name: "asc" }], include: { _count: { select: { requests: true } } } });
   return types;
}
