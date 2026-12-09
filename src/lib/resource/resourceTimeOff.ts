import "server-only";
import type { UserWithRole } from "@/lib/auth";
import { authorizeLeaveTargets } from "@/lib/leave/visibility";
import { listApprovedLeave } from "@/lib/leave/availability";
import { formatCalendarDay, formatLeaveRange } from "@/lib/leave/leaveRules";
import type { ResourceTimeOff } from "@/lib/resourceTimeOffView";

/** Includes visibility so unknown leave is never interpreted as zero leave. */
export async function getResourceTimeOffContext(actor: UserWithRole, userIds: number[], from: Date, to: Date): Promise<{ spans: ResourceTimeOff[]; authorizedUserIds: number[] }> {
   if (userIds.length === 0) return { spans: [], authorizedUserIds: [] };
   const allowed = await authorizeLeaveTargets(actor, userIds);
   const result: ResourceTimeOff[] = [];
   for (let i = 0; i < allowed.length; i += 2000) {
      const spans = await listApprovedLeave(allowed.slice(i, i + 2000), from, to);
      for (const span of spans) {
         const sameDay = span.startDate.getTime() === span.endDate.getTime();
         const endPortion = sameDay ? span.startPortion : span.endPortion;
         result.push({
            id: span.leaveRequestId, userId: span.userId,
            startDate: formatCalendarDay(span.startDate), endDate: formatCalendarDay(span.endDate),
            label: formatLeaveRange(span),
            startHalf: span.startPortion === "SECOND_HALF" ? 0.5 : 0,
            endHalf: endPortion === "FIRST_HALF" ? 0.5 : 1,
         });
      }
   }
   return { spans: result, authorizedUserIds: allowed };
}

/** Resource surfaces receive dates and portions only, restricted to the viewer's leave scope. */
export async function getResourceTimeOff(actor: UserWithRole, userIds: number[], from: Date, to: Date): Promise<ResourceTimeOff[]> {
   return (await getResourceTimeOffContext(actor, userIds, from, to)).spans;
}
