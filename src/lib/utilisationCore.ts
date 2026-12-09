// Project utilisation (pure): who has been on a project and for how many man-days.
// A man-day is one working day (weekends and company holidays excluded) on the project, weighted by the
// allocation %. Leave is not deducted. Rows for the same person on the same project never double count.
import { addCalendarDays, daysBetween, formatCalendarDay } from "@/lib/leave/leaveRules";
import { DEFAULT_WORKING_WEEKDAYS, isWorkingDay } from "@/lib/leave/workingDays";

export type ResourcePhase = "current" | "upcoming" | "previous";

export interface UtilisationRow {
  userId: number;
  allocation: number;
  allocationAt?: (day: Date) => number;
  start: Date;
  /** Actual release day. Only used once `released`; a still-assigned person counts up to today whatever the plan says. */
  end: Date | null;
  /** True once the person is no longer on the project (released). */
  released: boolean;
}

export interface ResourceUtilisation {
  userId: number;
  phase: ResourcePhase;
  workingDays: number;
  manDays: number;
  allocation: number;
  firstDay: Date;
  lastDay: Date | null;
}

const utcDay = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Man-days per person, from the first day of their first assignment up to the release date, or `asOf` while still on it. */
export function resourceUtilisation(
  rows: UtilisationRow[],
  asOf: Date,
  holidays: ReadonlySet<string> = new Set(),
  weekdays: number[] = DEFAULT_WORKING_WEEKDAYS,
): ResourceUtilisation[] {
  const today = utcDay(asOf);
  const byUser = new Map<number, UtilisationRow[]>();
  for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);

  const result: ResourceUtilisation[] = [];
  for (const [userId, list] of byUser) {
    const allocationOnDay = new Map<string, number>();
    let firstDay: Date | null = null;
    let lastDay: Date | null = null;
    let open = false;
    let started = false;
    let latestAllocation = 0;
    let latestStart = 0;

    for (const row of list) {
      const start = utcDay(row.start);
      const stop = row.released && row.end ? utcDay(row.end) : today;
      const end = stop.getTime() > today.getTime() ? today : stop;
      if (!firstDay || start.getTime() < firstDay.getTime()) firstDay = start;
      if (!row.released) open = true;
      if (row.released && row.end && (!lastDay || utcDay(row.end).getTime() > lastDay.getTime())) lastDay = utcDay(row.end);
      if (start.getTime() <= today.getTime()) started = true;
      if (start.getTime() >= latestStart) {
        latestStart = start.getTime();
        latestAllocation = row.allocation;
      }
      for (let n = 0, span = daysBetween(start, end); n <= span; n++) {
        const day = addCalendarDays(start, n);
        if (!isWorkingDay(day, holidays, weekdays)) continue;
        const key = formatCalendarDay(day);
        const allocation = row.allocationAt?.(new Date(day.getTime() + 86400000 - 1)) ?? row.allocation;
        if (row.allocationAt && allocation <= 0) continue;
        allocationOnDay.set(key, Math.max(allocationOnDay.get(key) ?? 0, allocation));
      }
    }

    let manDays = 0;
    for (const allocation of allocationOnDay.values()) manDays += allocation / 100;
    result.push({
      userId,
      phase: !open ? "previous" : started ? "current" : "upcoming",
      workingDays: allocationOnDay.size,
      manDays: Math.round(manDays * 10) / 10,
      allocation: latestAllocation,
      firstDay: firstDay as Date,
      lastDay: open ? null : lastDay,
    });
  }
  return result.sort((a, b) => b.manDays - a.manDays || a.userId - b.userId);
}

export interface ProjectUtilisationTotals {
  resources: number;
  current: number;
  upcoming: number;
  previous: number;
  manDays: number;
}

export function utilisationTotals(list: Pick<ResourceUtilisation, "phase" | "manDays">[]): ProjectUtilisationTotals {
  return {
    resources: list.length,
    current: list.filter((r) => r.phase === "current").length,
    upcoming: list.filter((r) => r.phase === "upcoming").length,
    previous: list.filter((r) => r.phase === "previous").length,
    manDays: Math.round(list.reduce((sum, r) => sum + r.manDays, 0) * 10) / 10,
  };
}

/** Serializable shape the Reports page hands to the client. */
interface UtilisationResource {
  userId: number;
  name: string;
  subtitle: string;
  phase: ResourcePhase;
  workingDays: number;
  manDays: number;
  allocation: number;
  from: string;
  to: string | null;
}

export interface ProjectUtilisation {
  projectId: number;
  code: string;
  name: string;
  status: string;
  start: string | null;
  end: string | null;
  hiddenResources: number;
  resources: UtilisationResource[];
}
