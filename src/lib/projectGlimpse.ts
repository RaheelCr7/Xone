import { projectReleaseBoundary } from "@/lib/resource/releaseDates";

export function glimpseMonths(from: Date, count = 6) {
  return Array.from({ length: count }, (_, offset) => {
    const start = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + offset, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    return { start, end, key: start.toISOString().slice(0, 7), label: start.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) };
  });
}

export function inGlimpseMonth(row: { startDate: Date; plannedReleaseDate: Date | null; actualReleaseDate: Date | null; status: string; projectEnd: Date | null }, month: { start: Date; end: Date }) {
  if (row.status === "CANCELLED" || (row.status === "RELEASED" && !row.actualReleaseDate)) return false;
  const planned = projectReleaseBoundary(row.plannedReleaseDate, row.projectEnd);
  const end = Math.min(planned?.getTime() ?? Infinity, row.actualReleaseDate?.getTime() ?? Infinity);
  return row.startDate < month.end && end > Math.max(month.start.getTime(), row.startDate.getTime());
}

/** Counts exclude the current month; it is always included once. */
export function glimpseWindow(today: Date, pastValue?: string, futureValue?: string) {
  const count = (value: string | undefined, fallback: number) => {
    if (value === undefined || !/^\d+$/.test(value)) return fallback;
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 && number <= 24 ? number : fallback;
  };
  const past = count(pastValue, 0);
  const future = count(futureValue, 11);
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - past, 1));
  return { past, future, months: glimpseMonths(from, past + future + 1) };
}
