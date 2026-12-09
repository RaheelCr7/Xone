import { addCalendarDays, parseCalendarDay } from "@/lib/leave/leaveRules";
import { isWorkingDay } from "@/lib/leave/workingDays";

export interface TimelineContribution {
   workingDays: number;
   leaveDays: number;
   availableDays: number;
   plannedDays: number;
   contributionDays: number;
   leavePercent: number;
   availablePercent: number;
   contributionPercent: number;
}

export function timelineWorkingOffsets(from: string, span: number, holidays: ReadonlySet<string>, weekdays: number[]): number[] {
   const first = parseCalendarDay(from);
   return Array.from({ length: span }, (_, offset) => offset)
      .filter((offset) => isWorkingDay(addCalendarDays(first, offset), holidays, weekdays));
}

/** Day equivalents within the assignment's intersection with the selected timeline window.
 * Leave intervals are half-open and may have half-day offsets. Their union is counted once.
 */
export function assignmentContribution(
   assignment: { startOff: number; endOff: number | null; percent: number; dailyShares?: number[] },
   leave: { startOff: number; endOff: number }[],
   workingOffsets: number[],
   span: number,
): TimelineContribution {
   const start = Math.max(0, assignment.startOff);
   const end = Math.min(span, assignment.endOff ?? span);
   const days = workingOffsets.filter((day) => day >= start && day < end);
   let leaveDays = 0;
   for (const day of days) {
      leaveDays += leaveFractionOnDay(day, leave);
   }
   const workingDays = days.length;
   const availableDays = workingDays - leaveDays;
   const plannedDays = days.reduce((sum, day) => sum + (assignment.dailyShares?.[day] ?? assignment.percent) / 100, 0);
   const contributionDays = days.reduce((sum, day) => sum + (1 - leaveFractionOnDay(day, leave)) * (assignment.dailyShares?.[day] ?? assignment.percent) / 100, 0);
   const percentOfWindow = (value: number) => workingDays === 0 ? 0 : value / workingDays * 100;
   return { workingDays, leaveDays, availableDays, plannedDays, contributionDays,
      leavePercent: percentOfWindow(leaveDays), availablePercent: percentOfWindow(availableDays), contributionPercent: percentOfWindow(contributionDays) };
}

export function leaveFractionOnDay(day: number, leave: { startOff: number; endOff: number }[]): number {
   const intervals = leave.map((entry) => ({ start: Math.max(day, entry.startOff), end: Math.min(day + 1, entry.endOff) }))
      .filter((entry) => entry.start < entry.end).sort((a, b) => a.start - b.start);
   let total = 0, lastEnd = day;
   for (const interval of intervals) {
      total += Math.max(0, interval.end - Math.max(lastEnd, interval.start));
      lastEnd = Math.max(lastEnd, interval.end);
   }
   return total;
}

const dayFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, useGrouping: false });
export const contributionNumber = (value: number): string => dayFormatter.format(value);
