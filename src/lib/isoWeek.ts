import {
  addDays,
  addMonths,
  format,
  getISOWeek,
  getISOWeekYear,
  setISOWeek,
  setISOWeekYear,
  startOfISOWeek,
  startOfMonth,
} from "date-fns";

// Zero-padded so string comparison sorts chronologically, e.g. "2026-W05" < "2026-W32".
export function isoWeekOf(date: Date): string {
  const year = getISOWeekYear(date);
  const week = String(getISOWeek(date)).padStart(2, "0");
  return `${year}-W${week}`;
}

export function currentIsoWeek(): string {
  return isoWeekOf(new Date());
}

/** Monday of the given ISO week (e.g. "2026-W32"). */
function isoWeekStart(isoWeek: string): Date {
  const [yearStr, weekStr] = isoWeek.split("-W");
  let date = setISOWeekYear(new Date(), Number(yearStr));
  date = setISOWeek(date, Number(weekStr));
  return startOfISOWeek(date);
}

/**
 * Which calendar month "owns" this ISO week, using the week's Thursday —
 * the same day ISO 8601 uses to decide a week's year, so a week is
 * attributed to whichever month contains most of its days.
 */
export function isoWeekMonthKey(isoWeek: string): string {
  const thursday = addDays(isoWeekStart(isoWeek), 3);
  return format(thursday, "yyyy-MM");
}

export function currentMonthKey(): string {
  return format(new Date(), "yyyy-MM");
}

export function monthKeyLabel(monthKey: string): string {
  return format(startOfMonth(new Date(`${monthKey}-01T00:00:00`)), "MMMM yyyy");
}

export function adjacentMonthKey(monthKey: string, delta: number): string {
  const date = addMonths(new Date(`${monthKey}-01T00:00:00`), delta);
  return format(date, "yyyy-MM");
}

/** Human-friendly label for user-facing text (emails, in-app copy) — "2026-W33" -> "August 2026 - W33". */
export function isoWeekLabel(isoWeek: string): string {
  const [, weekStr] = isoWeek.split("-W");
  return `${monthKeyLabel(isoWeekMonthKey(isoWeek))} - W${weekStr}`;
}
