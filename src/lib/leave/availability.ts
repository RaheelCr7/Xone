/**
 * F3 — the Availability contract. The single place that answers "is this person available on this day?".
 *
 *  - derived from APPROVED leave only (pending / rejected / cancelled never matter)
 *  - never reads or changes assignments; Bench / Shared stay purely assignment-derived and Leave is layered on top
 *  - never returns the free-text reason
 *
 * Dates are calendar days (00:00 UTC). Pass `localCalendarDay()` for "today".
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import {
   availabilityOnDay, localCalendarDay, nextLeaveAfter, parseCalendarDay,
   type AvailabilityStatus, type LeavePortionValue, type LeaveRecord,
} from "@/lib/leave/leaveRules";

export type { AvailabilityStatus, LeavePortionValue };

export interface UserAvailability {
   userId: number;
   date: Date;
   status: AvailabilityStatus;
   leave: { leaveRequestId: number; leaveType: string; portion: LeavePortionValue } | null;
   nextApprovedLeave: { leaveRequestId: number; leaveType: string; startDate: Date; endDate: Date; startPortion: LeavePortionValue } | null;
}

export interface ApprovedLeaveSpan {
   leaveRequestId: number;
   userId: number;
   leaveType: string;
   startDate: Date;
   endDate: Date;
   startPortion: LeavePortionValue;
   endPortion: LeavePortionValue;
}

const MAX_BATCH = 2_000;

/** Approved leave for many people that touches [from, to] (calendar days, inclusive). */
export async function listApprovedLeave(userIds: number[], from: Date, to: Date): Promise<ApprovedLeaveSpan[]> {
   const ids = [...new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (ids.length === 0) return [];
   if (ids.length > MAX_BATCH) throw new Error(`Availability batch exceeds ${MAX_BATCH} users.`);
   const rows = await prisma.leaveRequest.findMany({
      where: { userId: { in: ids }, status: "APPROVED", startDate: { lte: parseCalendarDay(to) }, endDate: { gte: parseCalendarDay(from) } },
      select: { id: true, userId: true, startDate: true, endDate: true, startPortion: true, endPortion: true, leaveType: { select: { name: true } } },
      orderBy: { startDate: "asc" },
   });
   return rows.map((row) => ({
      leaveRequestId: row.id, userId: row.userId, leaveType: row.leaveType.name,
      startDate: row.startDate, endDate: row.endDate, startPortion: row.startPortion, endPortion: row.endPortion,
   }));
}

export async function resolveUserAvailabilities(userIds: number[], date: Date = localCalendarDay()): Promise<Map<number, UserAvailability>> {
   const ids = [...new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   const result = new Map<number, UserAvailability>();
   if (ids.length === 0) return result;
   if (ids.length > MAX_BATCH) throw new Error(`Availability batch exceeds ${MAX_BATCH} users.`);
   const day = parseCalendarDay(date);

   const [users, approved] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, isActive: true } }),
      prisma.leaveRequest.findMany({
         where: { userId: { in: ids }, status: "APPROVED", endDate: { gte: day } },
         select: { id: true, userId: true, startDate: true, endDate: true, startPortion: true, endPortion: true, leaveType: { select: { name: true } } },
      }),
   ]);
   const byUser = new Map<number, LeaveRecord[]>();
   for (const row of approved) {
      const list = byUser.get(row.userId) ?? [];
      list.push({ id: row.id, leaveTypeName: row.leaveType.name, startDate: row.startDate, endDate: row.endDate, startPortion: row.startPortion, endPortion: row.endPortion });
      byUser.set(row.userId, list);
   }
   for (const user of users) {
      const records = byUser.get(user.id) ?? [];
      const today = availabilityOnDay(day, records);
      const next = nextLeaveAfter(day, records);
      result.set(user.id, {
         userId: user.id,
         date: day,
         status: user.isActive ? today.status : "INACTIVE",
         leave: today.leave,
         nextApprovedLeave: next
            ? { leaveRequestId: next.id, leaveType: next.leaveTypeName, startDate: next.startDate, endDate: next.endDate, startPortion: next.startPortion }
            : null,
      });
   }
   return result;
}

export async function resolveUserAvailability(userId: number, date: Date = localCalendarDay()): Promise<UserAvailability> {
   const found = (await resolveUserAvailabilities([userId], date)).get(userId);
   return found ?? { userId, date: parseCalendarDay(date), status: "INACTIVE", leave: null, nextApprovedLeave: null };
}

/** Approved leave overlapping [from, to] for one person, e.g. to warn about an assignment window. */
export async function findApprovedLeaveOverlap(userId: number, from: Date, to: Date): Promise<ApprovedLeaveSpan[]> {
   return listApprovedLeave([userId], from, to);
}

/** Who among `userIds` is fully or partly on approved leave on `date`. */
export async function listUnavailableOn(userIds: number[], date: Date = localCalendarDay()): Promise<UserAvailability[]> {
   const map = await resolveUserAvailabilities(userIds, date);
   return [...map.values()].filter((entry) => entry.status === "ON_LEAVE" || entry.status === "PARTIAL");
}
