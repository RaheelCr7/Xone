import { describe, expect, it } from "vitest";
import {
   assertLeaveTransition, availabilityOnDay, canReadLeaveReason, canTransitionLeave, formatLeaveRange, intervalsOverlap,
   LeaveRuleError, nextLeaveAfter, normalizeLeaveInterval, parseCalendarDay, type LeaveRecord,
} from "@/lib/leave/leaveRules";
import { canDecideLeave, decideLeaveApprover } from "@/lib/leave/approverCore";

const day = (s: string) => parseCalendarDay(s);
const interval = (start: string, end: string, sp: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF" = "FULL_DAY", ep: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF" = "FULL_DAY") =>
   normalizeLeaveInterval({ startDate: start, endDate: end, startPortion: sp, endPortion: ep });
const record = (id: number, i: ReturnType<typeof interval>, type = "Annual"): LeaveRecord => ({ id, leaveTypeName: type, ...i });

describe("F3 calendar days and validation", () => {
   it("parses real calendar days only", () => {
      expect(day("2026-09-28").toISOString()).toBe("2026-09-28T00:00:00.000Z");
      expect(() => parseCalendarDay("2026-02-30")).toThrow(LeaveRuleError);
      expect(() => parseCalendarDay("28/09/2026")).toThrow(LeaveRuleError);
   });
   it("rejects end before start and accepts equal dates", () => {
      expect(() => interval("2026-09-30", "2026-09-29")).toThrow(/before the start/);
      expect(interval("2026-09-30", "2026-09-30").endDate).toEqual(day("2026-09-30"));
   });
   it("normalizes a single-day request to one portion", () => {
      expect(interval("2026-09-30", "2026-09-30", "FIRST_HALF", "FULL_DAY").endPortion).toBe("FIRST_HALF");
   });
   it("rejects unreasonably long requests", () => {
      expect(() => interval("2026-01-01", "2028-01-01")).toThrow(/more than/);
   });
   it("formats ranges", () => {
      expect(formatLeaveRange(interval("2026-09-28", "2026-09-30"))).toBe("Sep 28 – Sep 30, 2026");
      expect(formatLeaveRange(interval("2026-09-28", "2026-09-28", "SECOND_HALF"))).toBe("Sep 28, 2026 (second half)");
   });
});

describe("F3 half-day overlap", () => {
   it("overlaps on shared full days, inclusive of both ends", () => {
      expect(intervalsOverlap(interval("2026-09-28", "2026-09-30"), interval("2026-09-30", "2026-10-02"))).toBe(true);
      expect(intervalsOverlap(interval("2026-09-28", "2026-09-29"), interval("2026-09-30", "2026-10-02"))).toBe(false);
   });
   it("lets morning and afternoon of the same day coexist", () => {
      expect(intervalsOverlap(interval("2026-09-28", "2026-09-28", "FIRST_HALF"), interval("2026-09-28", "2026-09-28", "SECOND_HALF"))).toBe(false);
      expect(intervalsOverlap(interval("2026-09-28", "2026-09-28", "FIRST_HALF"), interval("2026-09-28", "2026-09-28", "FIRST_HALF"))).toBe(true);
      expect(intervalsOverlap(interval("2026-09-28", "2026-09-28", "FIRST_HALF"), interval("2026-09-28", "2026-09-28"))).toBe(true);
   });
   it("applies startPortion to the first day and endPortion to the last day only", () => {
      const a = interval("2026-09-28", "2026-09-30", "SECOND_HALF", "FIRST_HALF");
      const monMorning = interval("2026-09-28", "2026-09-28", "FIRST_HALF");
      const wedAfternoon = interval("2026-09-30", "2026-09-30", "SECOND_HALF");
      const tuesday = interval("2026-09-29", "2026-09-29", "FIRST_HALF");
      expect(intervalsOverlap(a, monMorning)).toBe(false);
      expect(intervalsOverlap(a, wedAfternoon)).toBe(false);
      expect(intervalsOverlap(a, tuesday)).toBe(true);
   });
});

describe("F3 availability derivation", () => {
   it("full approved day is ON_LEAVE, outside is AVAILABLE", () => {
      const leaves = [record(1, interval("2026-09-28", "2026-09-30"))];
      expect(availabilityOnDay(day("2026-09-29"), leaves).status).toBe("ON_LEAVE");
      expect(availabilityOnDay(day("2026-09-30"), leaves).status).toBe("ON_LEAVE");
      expect(availabilityOnDay(day("2026-10-01"), leaves).status).toBe("AVAILABLE");
      expect(availabilityOnDay(day("2026-09-27"), leaves).leave).toBeNull();
   });
   it("a half day is PARTIAL; two complementary halves union to ON_LEAVE", () => {
      const am = record(1, interval("2026-09-28", "2026-09-28", "FIRST_HALF"), "Casual");
      const pm = record(2, interval("2026-09-28", "2026-09-28", "SECOND_HALF"), "Sick");
      expect(availabilityOnDay(day("2026-09-28"), [am]).status).toBe("PARTIAL");
      expect(availabilityOnDay(day("2026-09-28"), [am]).leave?.portion).toBe("FIRST_HALF");
      expect(availabilityOnDay(day("2026-09-28"), [am, pm]).status).toBe("ON_LEAVE");
   });
   it("boundary half days of a multi-day request are PARTIAL", () => {
      const leaves = [record(1, interval("2026-09-28", "2026-09-30", "SECOND_HALF", "FIRST_HALF"))];
      expect(availabilityOnDay(day("2026-09-28"), leaves).status).toBe("PARTIAL");
      expect(availabilityOnDay(day("2026-09-29"), leaves).status).toBe("ON_LEAVE");
      expect(availabilityOnDay(day("2026-09-30"), leaves).status).toBe("PARTIAL");
   });
   it("finds the next leave strictly after a day", () => {
      const leaves = [record(2, interval("2026-10-10", "2026-10-11")), record(1, interval("2026-10-01", "2026-10-02")), record(3, interval("2026-09-20", "2026-09-30"))];
      expect(nextLeaveAfter(day("2026-09-25"), leaves)?.id).toBe(1);
      expect(nextLeaveAfter(day("2026-10-11"), leaves)).toBeNull();
   });
});

describe("F3 state machine", () => {
   it("allows only the legal transitions", () => {
      expect(canTransitionLeave("PENDING", "APPROVED")).toBe(true);
      expect(canTransitionLeave("PENDING", "REJECTED")).toBe(true);
      expect(canTransitionLeave("PENDING", "CANCELLED")).toBe(true);
      expect(canTransitionLeave("APPROVED", "CANCELLED")).toBe(true);
   });
   it("never reopens terminal states", () => {
      for (const from of ["REJECTED", "CANCELLED"] as const) {
         for (const to of ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const) expect(canTransitionLeave(from, to)).toBe(false);
      }
      expect(canTransitionLeave("APPROVED", "REJECTED")).toBe(false);
      expect(canTransitionLeave("APPROVED", "PENDING")).toBe(false);
      expect(() => assertLeaveTransition("REJECTED", "APPROVED")).toThrow(LeaveRuleError);
   });
});

describe("F3 approver decision", () => {
   const mgr = { userId: 2, fullName: "Manager", active: true };
   const top = (id: number, active = true) => ({ userId: id, fullName: `Top ${id}`, active });
   it("uses the direct manager", () => {
      expect(decideLeaveApprover({ requesterId: 1, directManager: mgr, topOfHierarchy: [top(9)] })).toMatchObject({ status: "RESOLVED", approverId: 2, source: "DIRECT_MANAGER" });
   });
   it("falls back to a single top-level user when the manager is missing or inactive", () => {
      expect(decideLeaveApprover({ requesterId: 1, directManager: null, topOfHierarchy: [top(9)] })).toMatchObject({ approverId: 9, source: "TOP_OF_HIERARCHY" });
      expect(decideLeaveApprover({ requesterId: 1, directManager: { ...mgr, active: false }, topOfHierarchy: [top(9)] })).toMatchObject({ approverId: 9 });
   });
   it("never lets a person approve themselves", () => {
      expect(decideLeaveApprover({ requesterId: 9, directManager: null, topOfHierarchy: [top(9)] })).toMatchObject({ status: "UNRESOLVED", code: "NO_APPROVER" });
      expect(decideLeaveApprover({ requesterId: 2, directManager: { ...mgr, userId: 2 }, topOfHierarchy: [top(9)] })).toMatchObject({ approverId: 9 });
      expect(canDecideLeave({ actorId: 5, requesterId: 5, approverId: 5 })).toBe(false);
   });
   it("fails closed when ambiguous or absent", () => {
      expect(decideLeaveApprover({ requesterId: 1, directManager: null, topOfHierarchy: [top(8), top(9)] })).toMatchObject({ code: "AMBIGUOUS_APPROVER" });
      expect(decideLeaveApprover({ requesterId: 1, directManager: null, topOfHierarchy: [top(8, false)] })).toMatchObject({ code: "NO_APPROVER" });
   });
   it("only the snapshot approver may decide", () => {
      expect(canDecideLeave({ actorId: 2, requesterId: 1, approverId: 2 })).toBe(true);
      expect(canDecideLeave({ actorId: 3, requesterId: 1, approverId: 2 })).toBe(false);
      expect(canDecideLeave({ actorId: 2, requesterId: 1, approverId: null })).toBe(false);
   });
});

describe("F3 reason privacy rule", () => {
   it("only the requester and approver read the reason", () => {
      expect(canReadLeaveReason("SELF")).toBe(true);
      expect(canReadLeaveReason("APPROVER")).toBe(true);
      for (const relation of ["TEAM_LEAD", "DEVELOPMENT_MANAGER", "ORGANIZATION", null] as const) expect(canReadLeaveReason(relation)).toBe(false);
   });
});
