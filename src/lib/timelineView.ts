import { DAY_MS } from "@/lib/dates";
import { leaveFractionOnDay, type TimelineContribution } from "@/lib/timelineContribution";
// Pure helpers for the assignment timeline. No Prisma / server-only imports, so the server page,
// the client component and unit tests can all use them. Days are UTC calendar days; "offsets" are
// whole days counted from the first day of the visible window.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const RANGE_OPTIONS = [
   { weeks: 4, label: "1 month" },
   { weeks: 12, label: "3 months" },
   { weeks: 26, label: "6 months" },
] as const;
const DEFAULT_WEEKS = 12;
export const MAX_TIMELINE_PEOPLE = 80;

export interface TimelineItem {
   /** Omitted when the viewer cannot see this person's leave availability. */
   contribution?: TimelineContribution;
   id: number;
   projectId: number;
   projectName: string;
   percent: number;
   dailyShares?: number[];
   startOff: number;
   /** First day the person is NOT on the project any more. Null = no end date. */
   endOff: number | null;
   startLabel: string;
   /** The last day on the project, e.g. "20 Oct". Null = no end date. */
   endLabel: string | null;
   teamLead: string | null;
   startsLater: boolean;
}

interface TimelineLeave {
   id: number;
   startOff: number;
   /** Exclusive end. */
   endOff: number;
   label: string;
   resumeLabel?: string;
}

/** Clip time off to a single assignment and the visible window, preserving half-day boundaries. */
export function timeOffSegments(item: Pick<TimelineItem, "startOff" | "endOff">, leave: TimelineLeave[], span: number): TimelineLeave[] {
   const start = Math.max(0, item.startOff);
   const end = Math.min(span, item.endOff ?? span);
   return leave.map((entry) => ({ ...entry, startOff: Math.max(start, entry.startOff), endOff: Math.min(end, entry.endOff) }))
      .filter((entry) => entry.startOff < entry.endOff);
}

export interface TimelinePerson {
   userId: number;
   name: string;
   subtitle: string;
   /** Share of time booked today (only assignments that are in effect today). */
   booked: number;
   items: TimelineItem[];
   leave: TimelineLeave[];
   /** Offset from which the person has no assignment left, or null when something runs on. */
   freeFromOff: number | null;
   freeFromLabel: string | null;
}

export interface TimelineTick {
   off: number;
   label: string;
}

export interface TimelineData {
   workingOffsets?: number[];
   planningFromOff?: number;
   span: number;
   todayOff: number | null;
   ticks: TimelineTick[];
   people: TimelinePerson[];
}

/** One planning row per person/project/leave, restricted to overlapping assignments. */
export function projectTimeOffRows(data: TimelineData) {
   const result = new Map<string, { key: string; userId: number; name: string; role: string; projectId: number; projectName: string; itemId: number; label: string; resumeLabel?: string; startOff: number; segments: { startOff: number; endOff: number }[] }>();
   for (const person of data.people) for (const item of person.items) {
      for (const leave of timeOffSegments(item, person.leave, data.span)) {
         if (leave.endOff <= (data.planningFromOff ?? data.todayOff ?? 0)) continue;
         const key = `${person.userId}-${item.projectId}-${leave.id}`;
         const row = result.get(key) ?? { key, userId: person.userId, name: person.name, role: person.subtitle, projectId: item.projectId, projectName: item.projectName, itemId: item.id, label: leave.label, resumeLabel: leave.resumeLabel, startOff: leave.startOff, segments: [] };
         row.startOff = Math.min(row.startOff, leave.startOff);
         row.segments.push(leave);
         result.set(key, row);
      }
   }
   return [...result.values()].map(row => ({ ...row, daysOff: data.workingOffsets ? data.workingOffsets.reduce((sum, day) => sum + leaveFractionOnDay(day, row.segments), 0) : null })).sort((a, b) => a.startOff - b.startOff || a.projectName.localeCompare(b.projectName) || a.name.localeCompare(b.name));
}

const dayNumber = (iso: string): number => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / DAY_MS);
const isoFromDayNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

export function addIsoDays(iso: string, days: number): string {
   return isoFromDayNumber(dayNumber(iso) + days);
}

export function shortDay(iso: string): string {
   return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
}

/** The Monday on or before the given day. */
export function mondayOnOrBefore(iso: string): string {
   const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
   return addIsoDays(iso, -((weekday + 6) % 7));
}

/** The default window starts on the Monday of last week, so a little recent history shows. */
export function defaultFrom(todayIso: string): string {
   return mondayOnOrBefore(addIsoDays(todayIso, -7));
}

export function normaliseWeeks(value: number): number {
   return RANGE_OPTIONS.some((option) => option.weeks === value) ? value : DEFAULT_WEEKS;
}

/** "21 Sep to 12 Dec" (years appear only when the window crosses a year). */
export function rangeLabel(fromIso: string, lastDayIso: string): string {
   const crosses = fromIso.slice(0, 4) !== lastDayIso.slice(0, 4);
   return `${shortDay(fromIso)}${crosses ? ` ${fromIso.slice(0, 4)}` : ""} to ${shortDay(lastDayIso)}${crosses ? ` ${lastDayIso.slice(0, 4)}` : ""}`;
}

/** Axis marks: every week for short windows, the 1st of each month for the long one. */
export function axisTicks(fromIso: string, weeks: number): TimelineTick[] {
   const span = weeks * 7;
   const start = dayNumber(fromIso);
   if (weeks <= 12) {
      return Array.from({ length: weeks }, (_, i) => ({ off: i * 7, label: shortDay(isoFromDayNumber(start + i * 7)) }));
   }
   const ticks: TimelineTick[] = [{ off: 0, label: shortDay(fromIso) }];
   for (let off = 1; off < span; off++) {
      const iso = isoFromDayNumber(start + off);
      if (iso.slice(8, 10) === "01") ticks.push({ off, label: MONTHS[Number(iso.slice(5, 7)) - 1] });
   }
   // A partial-month start can be only one day before the next month marker.
   // Prefer that month label rather than drawing both into the same space.
   if (ticks.length > 1 && ticks[1].off < 14) ticks.shift();
   return ticks;
}

/** Shift the window by half its length, in whole weeks. */
export function shiftDays(weeks: number): number {
   return Math.max(1, Math.floor(weeks / 2)) * 7;
}

export interface LaneBar {
   id: number;
   start: number;
   end: number;
}

/** Greedy lanes: each bar goes into the first lane whose previous bar has already ended. */
export function assignLanes(bars: LaneBar[]): { laneOf: Map<number, number>; count: number } {
   const laneEnds: number[] = [];
   const laneOf = new Map<number, number>();
   for (const bar of [...bars].sort((a, b) => a.start - b.start || a.end - b.end || a.id - b.id)) {
      let lane = laneEnds.findIndex((end) => end <= bar.start);
      if (lane === -1) {
         lane = laneEnds.length;
         laneEnds.push(bar.end);
      } else {
         laneEnds[lane] = bar.end;
      }
      laneOf.set(bar.id, lane);
   }
   return { laneOf, count: Math.max(1, laneEnds.length) };
}

/** Left / width as a percentage of the window, clipped to it. Null when the bar is entirely outside. */
export function barGeometry(startOff: number, endOff: number | null, span: number): { left: number; width: number } | null {
   const end = endOff ?? span;
   if (end <= 0 || startOff >= span) return null;
   const left = (Math.max(0, startOff) / span) * 100;
   const right = (Math.min(span, end) / span) * 100;
   return { left, width: Math.max(0.8, right - left) };
}

/** Where a person becomes free: the end of their last assignment, only when nothing runs on and it lies inside the window. */
export function freeFromOffset(ends: (number | null)[], span: number): number | null {
   if (ends.length === 0 || ends.some((end) => end === null)) return null;
   const last = Math.max(...(ends as number[]));
   if (last >= span) return null;
   return Math.max(0, last);
}

export function bookedClass(booked: number): "over" | "full" | "ok" {
   return booked > 100 ? "over" : booked === 100 ? "full" : "ok";
}

export function personMatches(person: Pick<TimelinePerson, "name" | "subtitle">, query: string): boolean {
   const q = query.trim().toLowerCase();
   return !q || `${person.name} ${person.subtitle}`.toLowerCase().includes(q);
}

export function peopleText(count: number): string {
   return count === 1 ? "1 person" : `${count} people`;
}

export interface ProjectLegendEntry {
   projectId: number;
   name: string;
}

export function legendProjects(people: Pick<TimelinePerson, "items">[]): ProjectLegendEntry[] {
   const seen = new Map<number, string>();
   for (const person of people) for (const item of person.items) seen.set(item.projectId, item.projectName);
   return [...seen].map(([projectId, name]) => ({ projectId, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export interface ProjectGroup {
   projectId: number;
   name: string;
   people: { person: TimelinePerson; items: TimelineItem[] }[];
}

/** One group per project, each person once with only that project's bars. */
export function groupByProject(people: TimelinePerson[]): ProjectGroup[] {
   const groups = new Map<number, ProjectGroup>();
   for (const person of people) {
      const byProject = new Map<number, TimelineItem[]>();
      for (const item of person.items) byProject.set(item.projectId, [...(byProject.get(item.projectId) ?? []), item]);
      for (const [projectId, items] of byProject) {
         const group = groups.get(projectId) ?? { projectId, name: items[0].projectName, people: [] };
         group.people.push({ person, items });
         groups.set(projectId, group);
      }
   }
   return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function itemLabel(item: Pick<TimelineItem, "projectName" | "percent" | "endLabel" | "endOff">, span: number): string {
   const ends = item.endLabel && item.endOff !== null && item.endOff <= span ? ` · ends ${item.endLabel}` : "";
   return `${item.projectName} · ${item.percent}%${ends}`;
}
