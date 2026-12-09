import { DAY_MS } from "@/lib/dates";
import { DomainError } from "@/lib/errors";
// Pure Leave rules (no Prisma / server-only). One place defines what a leave interval means.
//
// SEMANTICS
//  - startDate and endDate are CALENDAR days, both inclusive (Sep 28 – Sep 30 = three days).
//  - A calendar day is represented as a Date at 00:00 UTC. Nothing here depends on the server timezone
//    except `localCalendarDay`, which turns "now" into the local calendar day once, at the edge.
//  - Portions say which part of a day is ON LEAVE. startPortion is the first day, endPortion the last,
//    every day in between is a full day. A single-day request uses one portion (endPortion is normalized).
//  - A day is covered by two halves (AM = first half, PM = second half). Two requests overlap only if some
//    day shares a half, so "Mon morning" and "Mon afternoon" may coexist.

export type LeaveStatusValue = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type LeavePortionValue = "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
export type AvailabilityStatus = "AVAILABLE" | "PARTIAL" | "ON_LEAVE" | "INACTIVE";

export class LeaveRuleError extends DomainError {
   constructor(message: string) { super(message, "LEAVE_RULE"); }
}

const MAX_LEAVE_DAYS = 366;

export interface LeaveInterval {
   startDate: Date;
   endDate: Date;
   startPortion: LeavePortionValue;
   endPortion: LeavePortionValue;
}

// ─── Calendar days ───

export function parseCalendarDay(input: string | Date): Date {
   if (input instanceof Date) {
      if (Number.isNaN(input.getTime())) throw new LeaveRuleError("A valid date is required.");
      return new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
   }
   const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
   if (!match) throw new LeaveRuleError("Dates must be in YYYY-MM-DD format.");
   const [, y, m, d] = match.map(Number);
   const date = new Date(Date.UTC(y, m - 1, d));
   if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new LeaveRuleError("That is not a real calendar date.");
   return date;
}

/** Today's calendar day in the server's local timezone, as a 00:00 UTC day. */
export function localCalendarDay(now: Date = new Date()): Date {
   return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export const formatCalendarDay = (day: Date): string => day.toISOString().slice(0, 10);
export const addCalendarDays = (day: Date, days: number): Date => new Date(day.getTime() + days * DAY_MS);
export const daysBetween = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / DAY_MS);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatDayShort(day: Date): string {
   return `${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}`;
}

const PORTION_LABEL: Record<LeavePortionValue, string> = { FULL_DAY: "full day", FIRST_HALF: "first half", SECOND_HALF: "second half" };
export const portionLabel = (portion: LeavePortionValue): string => PORTION_LABEL[portion];

/** "Sep 28 – Sep 30, 2026", "Sep 28, 2026 (first half)". */
export function formatLeaveRange(interval: LeaveInterval): string {
   const year = interval.endDate.getUTCFullYear();
   if (daysBetween(interval.startDate, interval.endDate) === 0) {
      const suffix = interval.startPortion === "FULL_DAY" ? "" : ` (${portionLabel(interval.startPortion)})`;
      return `${formatDayShort(interval.startDate)}, ${year}${suffix}`;
   }
   const first = interval.startPortion === "FULL_DAY" ? "" : ` (${portionLabel(interval.startPortion)})`;
   const last = interval.endPortion === "FULL_DAY" ? "" : ` (${portionLabel(interval.endPortion)})`;
   return `${formatDayShort(interval.startDate)}${first} – ${formatDayShort(interval.endDate)}${last}, ${year}`;
}

// ─── Validation ───

export function normalizeLeaveInterval(input: {
   startDate: string | Date;
   endDate: string | Date;
   startPortion?: LeavePortionValue;
   endPortion?: LeavePortionValue;
}): LeaveInterval {
   const startDate = parseCalendarDay(input.startDate);
   const endDate = parseCalendarDay(input.endDate);
   if (endDate.getTime() < startDate.getTime()) throw new LeaveRuleError("The end date cannot be before the start date.");
   if (daysBetween(startDate, endDate) + 1 > MAX_LEAVE_DAYS) throw new LeaveRuleError(`A leave request cannot span more than ${MAX_LEAVE_DAYS} days.`);
   const startPortion = input.startPortion ?? "FULL_DAY";
   const single = daysBetween(startDate, endDate) === 0;
   const endPortion = single ? startPortion : (input.endPortion ?? "FULL_DAY");
   for (const portion of [startPortion, endPortion]) {
      if (portion !== "FULL_DAY" && portion !== "FIRST_HALF" && portion !== "SECOND_HALF") throw new LeaveRuleError("Unknown leave portion.");
   }
   return { startDate, endDate, startPortion, endPortion };
}

// ─── Halves ───

const AM = 1;
const PM = 2;
const portionMask = (portion: LeavePortionValue): number => (portion === "FIRST_HALF" ? AM : portion === "SECOND_HALF" ? PM : AM | PM);

/** Bitmask of the halves of `day` that this request puts on leave (0 when the day is outside it). */
export function halvesOn(interval: LeaveInterval, day: Date): number {
   const t = day.getTime();
   if (t < interval.startDate.getTime() || t > interval.endDate.getTime()) return 0;
   if (t === interval.startDate.getTime()) return portionMask(interval.startPortion);
   if (t === interval.endDate.getTime()) return portionMask(interval.endPortion);
   return AM | PM;
}

export function intervalsOverlap(a: LeaveInterval, b: LeaveInterval): boolean {
   const from = Math.max(a.startDate.getTime(), b.startDate.getTime());
   const to = Math.min(a.endDate.getTime(), b.endDate.getTime());
   for (let t = from; t <= to; t += DAY_MS) {
      const day = new Date(t);
      if ((halvesOn(a, day) & halvesOn(b, day)) !== 0) return true;
   }
   return false;
}

// ─── Availability ───

export interface LeaveRecord extends LeaveInterval {
   id: number;
   leaveTypeName: string;
}

export interface AvailabilityOnDay {
   status: Exclude<AvailabilityStatus, "INACTIVE">;
   /** The approved leave that decides the status (the one covering the most of the day). */
   leave: { leaveRequestId: number; leaveType: string; portion: LeavePortionValue } | null;
}

/** Derived from APPROVED requests only. Pending, rejected and cancelled leave never make anyone unavailable. */
export function availabilityOnDay(day: Date, approved: LeaveRecord[]): AvailabilityOnDay {
   let union = 0;
   let best: { record: LeaveRecord; mask: number } | null = null;
   for (const record of approved) {
      const mask = halvesOn(record, day);
      if (mask === 0) continue;
      union |= mask;
      if (!best || popcount(mask) > popcount(best.mask)) best = { record, mask };
   }
   if (union === 0 || !best) return { status: "AVAILABLE", leave: null };
   const portion: LeavePortionValue = union === (AM | PM) ? "FULL_DAY" : union === AM ? "FIRST_HALF" : "SECOND_HALF";
   return {
      status: union === (AM | PM) ? "ON_LEAVE" : "PARTIAL",
      leave: { leaveRequestId: best.record.id, leaveType: best.record.leaveTypeName, portion },
   };
}

const popcount = (mask: number): number => (mask & AM ? 1 : 0) + (mask & PM ? 1 : 0);

/** Earliest approved leave that starts after `day` (the "next approved leave"). */
export function nextLeaveAfter(day: Date, approved: LeaveRecord[]): LeaveRecord | null {
   return approved
      .filter((record) => record.startDate.getTime() > day.getTime())
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0] ?? null;
}

// ─── State machine ───

const TRANSITIONS: Record<LeaveStatusValue, LeaveStatusValue[]> = {
   PENDING: ["APPROVED", "REJECTED", "CANCELLED"],
   APPROVED: ["CANCELLED"],
   REJECTED: [],
   CANCELLED: [],
};

export const canTransitionLeave = (from: LeaveStatusValue, to: LeaveStatusValue): boolean => TRANSITIONS[from].includes(to);

export function assertLeaveTransition(from: LeaveStatusValue, to: LeaveStatusValue): void {
   if (!canTransitionLeave(from, to)) throw new LeaveRuleError(`A ${from.toLowerCase()} leave request cannot become ${to.toLowerCase()}.`);
}

/** Statuses that occupy the calendar for overlap purposes. */
export const EFFECTIVE_LEAVE_STATUSES: LeaveStatusValue[] = ["PENDING", "APPROVED"];

// ─── Redaction ───

export type LeaveViewerRelation = "SELF" | "APPROVER" | "TEAM_LEAD" | "DEVELOPMENT_MANAGER" | "PROJECT_LEADER" | "ORGANIZATION";

/** Only the requester and the approver may read the free-text reason. Everyone else sees type, dates and status. */
export function canReadLeaveReason(relation: LeaveViewerRelation | null): boolean {
   return relation === "SELF" || relation === "APPROVER";
}
