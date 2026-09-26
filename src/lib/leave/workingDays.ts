// Working-day arithmetic for leave (pure). Weekends come from WORKING_DAYS (ISO weekdays, default Mon–Fri) and company
// holidays from the Holiday table. Half days count 0.5. Availability itself is unchanged: a request still spans its
// calendar days; working days are used for allowances and for showing how many days a request really costs.
import { addCalendarDays, daysBetween, formatCalendarDay, halvesOn, type LeaveInterval } from "@/lib/leave/leaveRules";

export const DEFAULT_WORKING_WEEKDAYS = [1, 2, 3, 4, 5];

/** "1,2,3,4,5" (Monday=1 … Sunday=7). Invalid or empty input falls back to Monday–Friday. */
export function parseWorkingWeekdays(value: string | undefined): number[] {
   const days = (value ?? "").split(",").map((part) => Number(part.trim())).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
   return days.length > 0 ? [...new Set(days)].sort() : DEFAULT_WORKING_WEEKDAYS;
}

const isoWeekday = (day: Date): number => (day.getUTCDay() === 0 ? 7 : day.getUTCDay());

export function isWorkingDay(day: Date, holidays: ReadonlySet<string>, weekdays: number[] = DEFAULT_WORKING_WEEKDAYS): boolean {
   return weekdays.includes(isoWeekday(day)) && !holidays.has(formatCalendarDay(day));
}

/** Working days a request costs, optionally limited to [from, to] (inclusive calendar days), e.g. one calendar year. */
export function countWorkingDays(interval: LeaveInterval, holidays: ReadonlySet<string>, weekdays: number[] = DEFAULT_WORKING_WEEKDAYS, limit?: { from: Date; to: Date }): number {
   const start = limit && limit.from.getTime() > interval.startDate.getTime() ? limit.from : interval.startDate;
   const end = limit && limit.to.getTime() < interval.endDate.getTime() ? limit.to : interval.endDate;
   let total = 0;
   for (let n = 0, span = daysBetween(start, end); n <= span; n++) {
      const day = addCalendarDays(start, n);
      if (!isWorkingDay(day, holidays, weekdays)) continue;
      const mask = halvesOn(interval, day);
      total += mask === 3 ? 1 : mask === 0 ? 0 : 0.5;
   }
   return total;
}

export const yearRange = (year: number) => ({ from: new Date(Date.UTC(year, 0, 1)), to: new Date(Date.UTC(year, 11, 31)) });

export interface AllowanceCheck { ok: boolean; message?: string; used: number; pending: number; requested: number; allowance: number }

/** Would `requested` more working days fit in the year's allowance? */
export function checkAllowance(input: { allowance: number; used: number; pending: number; requested: number; year: number; typeName: string }): AllowanceCheck {
   const left = input.allowance - input.used - input.pending;
   if (input.requested <= left) return { ok: true, ...input };
   return {
      ok: false, ...input,
      message: `This request uses ${input.requested} working day${input.requested === 1 ? "" : "s"} of ${input.typeName}, but only ${Math.max(0, left)} of your ${input.allowance}-day ${input.year} allowance ${Math.max(0, left) === 1 ? "is" : "are"} left (${input.used} used, ${input.pending} pending).`,
   };
}
