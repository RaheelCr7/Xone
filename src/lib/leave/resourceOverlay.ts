/**
 * F3 — Leave as an overlay on Resource views. Nothing here reads or writes assignments:
 * Bench and Shared remain assignment-derived, and leave never becomes a permanent capacity loss.
 * No leave type and no reason are exposed to Resource surfaces.
 */
import "server-only";
import { resolveUserAvailabilities, type AvailabilityStatus } from "@/lib/leave/availability";
import { addCalendarDays, localCalendarDay } from "@/lib/leave/leaveRules";

export interface LeaveOverlay {
   status: AvailabilityStatus;
   /** Approved leave starting within the horizon (not today's leave). */
   upcoming: { startDate: Date; endDate: Date } | null;
}

export const UPCOMING_LEAVE_DAYS = 14;

export async function getLeaveOverlay(userIds: number[], horizonDays: number = UPCOMING_LEAVE_DAYS): Promise<Map<number, LeaveOverlay>> {
   const today = localCalendarDay();
   const limit = addCalendarDays(today, horizonDays).getTime();
   const availability = await resolveUserAvailabilities(userIds, today);
   const result = new Map<number, LeaveOverlay>();
   for (const [userId, entry] of availability) {
      const next = entry.nextApprovedLeave;
      result.set(userId, {
         status: entry.status,
         upcoming: next && next.startDate.getTime() <= limit ? { startDate: next.startDate, endDate: next.endDate } : null,
      });
   }
   return result;
}
