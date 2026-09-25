import { addDays, format, startOfISOWeek } from "date-fns";
import { isoWeekOf } from "@/lib/isoWeek";

export function scorePeriodLabel(score: { reviewPeriod?: { label: string } | null; isoWeek: string }): string {
  if (score.reviewPeriod) return score.reviewPeriod.label;
  return score.isoWeek;
}

export function weeksOverlappingMonth(monthStart: Date, nextMonthStart: Date): string[] {
  const weeks = new Set<string>();
  for (let day = startOfISOWeek(monthStart); day < nextMonthStart; day = addDays(day, 7)) {
    weeks.add(isoWeekOf(day));
  }
  return [...weeks];
}

export function monthBounds(monthKey: string): { start: Date; next: Date } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) throw new Error("Invalid month.");
  const start = new Date(`${monthKey}-01T00:00:00`);
  const next = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  if (format(start, "yyyy-MM") !== monthKey) throw new Error("Invalid month.");
  return { start, next };
}

export function sortScoresByPeriodStart<T extends { reviewPeriod?: { startDate: Date } | null; submittedAt: Date }>(scores: T[]): T[] {
  return [...scores].sort((a, b) =>
    (b.reviewPeriod?.startDate ?? b.submittedAt).getTime()
    - (a.reviewPeriod?.startDate ?? a.submittedAt).getTime());
}
