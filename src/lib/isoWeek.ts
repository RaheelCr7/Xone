import { getISOWeek, getISOWeekYear } from "date-fns";

// Zero-padded so string comparison sorts chronologically, e.g. "2026-W05" < "2026-W32".
export function isoWeekOf(date: Date): string {
  const year = getISOWeekYear(date);
  const week = String(getISOWeek(date)).padStart(2, "0");
  return `${year}-W${week}`;
}

export function currentIsoWeek(): string {
  return isoWeekOf(new Date());
}
