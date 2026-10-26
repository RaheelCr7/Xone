/**
 * Day arithmetic shared by every module. Two notions of "today" exist on purpose:
 *
 *  - Leave and holidays work in UTC calendar days (`utcDayStart`), because a leave day is a date, not an instant.
 *  - Resource planning (assignments, releases, forecasts) works in the organisation's local day (`localDayStart`):
 *    the server clock runs in APP_TIMEZONE (see src/lib/timezone.ts), so local midnight is the organisation's midnight.
 *
 * Do not call `setHours(0, 0, 0, 0)` elsewhere; pick one of these helpers so the choice is visible at the call site.
 */
export const DAY_MS = 86_400_000;

/** Midnight at the start of `date`'s organisation-local day. */
export function localDayStart(date: Date = new Date()): Date {
  const copy = new Date(date);
  // eslint-disable-next-line no-restricted-syntax -- the one sanctioned place for local midnight
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Midnight UTC at the start of `date`'s UTC calendar day. */
export function utcDayStart(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** `date` moved by whole days (keeps the time of day). */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Whole days from `from` to `to`, rounded down; negative when `to` is earlier. */
export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}
