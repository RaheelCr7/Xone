import "server-only";
import { prisma } from "@/lib/prisma";
import { countWorkingDays, parseWorkingWeekdays, yearRange } from "@/lib/leave/workingDays";
import { formatCalendarDay } from "@/lib/leave/leaveRules";

export const workingWeekdays = (): number[] => parseWorkingWeekdays(process.env.WORKING_DAYS);

export async function loadHolidaySet(from: Date, to: Date): Promise<Set<string>> {
   const rows = await prisma.holiday.findMany({ where: { date: { gte: from, lte: to } }, select: { date: true } });
   return new Set(rows.map((row) => formatCalendarDay(row.date)));
}

export interface LeaveBalance { leaveTypeId: number; name: string; allowance: number; used: number; pending: number; left: number }

/** Working days used (approved) and pending per leave type with an annual allowance, for one calendar year. */
export async function getLeaveBalances(userId: number, year: number, client: Pick<typeof prisma, "leaveType" | "leaveRequest" | "holiday"> = prisma): Promise<LeaveBalance[]> {
   const { from, to } = yearRange(year);
   const types = await client.leaveType.findMany({ where: { active: true, annualAllowanceDays: { not: null } }, orderBy: [{ displayOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, annualAllowanceDays: true } });
   if (types.length === 0) return [];
   const [requests, holidayRows] = await Promise.all([
      client.leaveRequest.findMany({ where: { userId, leaveTypeId: { in: types.map((type) => type.id) }, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: to }, endDate: { gte: from } }, select: { leaveTypeId: true, status: true, startDate: true, endDate: true, startPortion: true, endPortion: true } }),
      client.holiday.findMany({ where: { date: { gte: from, lte: to } }, select: { date: true } }),
   ]);
   const holidays = new Set(holidayRows.map((row) => formatCalendarDay(row.date)));
   const weekdays = workingWeekdays();
   return types.map((type) => {
      let used = 0, pending = 0;
      for (const request of requests.filter((row) => row.leaveTypeId === type.id)) {
         const days = countWorkingDays(request, holidays, weekdays, { from, to });
         if (request.status === "APPROVED") used += days; else pending += days;
      }
      const allowance = type.annualAllowanceDays as number;
      return { leaveTypeId: type.id, name: type.name, allowance, used, pending, left: Math.max(0, allowance - used - pending) };
   });
}
