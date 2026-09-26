import { describe, expect, it } from "vitest";
import { checkAllowance, countWorkingDays, isWorkingDay, parseWorkingWeekdays, yearRange } from "@/lib/leave/workingDays";
import { normalizeLeaveInterval } from "@/lib/leave/leaveRules";

const range = (s: string, e: string, sp?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF", ep?: "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF") => normalizeLeaveInterval({ startDate: s, endDate: e, startPortion: sp, endPortion: ep });
const none = new Set<string>();

describe("working days", () => {
   it("excludes weekends: Friday to Monday costs two days, a weekend alone costs none", () => {
      expect(countWorkingDays(range("2026-10-02", "2026-10-05"), none)).toBe(2);   // Fri..Mon
      expect(countWorkingDays(range("2026-10-03", "2026-10-04"), none)).toBe(0);   // Sat..Sun
      expect(countWorkingDays(range("2026-09-28", "2026-10-02"), none)).toBe(5);
   });
   it("excludes company holidays", () => {
      expect(countWorkingDays(range("2026-09-28", "2026-10-02"), new Set(["2026-09-30"]))).toBe(4);
      expect(isWorkingDay(new Date("2026-09-30T00:00:00Z"), new Set(["2026-09-30"]))).toBe(false);
   });
   it("half days count 0.5, on the first and last day only", () => {
      expect(countWorkingDays(range("2026-09-28", "2026-09-28", "FIRST_HALF"), none)).toBe(0.5);
      expect(countWorkingDays(range("2026-09-28", "2026-09-30", "SECOND_HALF", "FIRST_HALF"), none)).toBe(2);
   });
   it("respects a different working week and limits counting to one calendar year", () => {
      const sixDay = parseWorkingWeekdays("1,2,3,4,5,6");
      expect(countWorkingDays(range("2026-10-03", "2026-10-04"), none, sixDay)).toBe(1);   // Saturday now works
      const acrossNewYear = range("2026-12-28", "2027-01-05");
      const y2026 = yearRange(2026), y2027 = yearRange(2027);
      expect(countWorkingDays(acrossNewYear, none, undefined, y2026) + countWorkingDays(acrossNewYear, none, undefined, y2027)).toBe(countWorkingDays(acrossNewYear, none));
      expect(countWorkingDays(acrossNewYear, none, undefined, y2026)).toBe(4);            // Mon 28 .. Thu 31
   });
   it("bad WORKING_DAYS values fall back to Monday-Friday", () => {
      expect(parseWorkingWeekdays(undefined)).toEqual([1, 2, 3, 4, 5]);
      expect(parseWorkingWeekdays("x,9,0")).toEqual([1, 2, 3, 4, 5]);
      expect(parseWorkingWeekdays("6, 7")).toEqual([6, 7]);
   });
});

describe("annual allowance", () => {
   it("allows a request that fits and refuses one that does not, saying exactly why", () => {
      expect(checkAllowance({ allowance: 20, used: 10, pending: 2, requested: 8, year: 2026, typeName: "Annual Leave" }).ok).toBe(true);
      const over = checkAllowance({ allowance: 20, used: 10, pending: 2, requested: 9, year: 2026, typeName: "Annual Leave" });
      expect(over.ok).toBe(false);
      expect(over.message).toBe("This request uses 9 working days of Annual Leave, but only 8 of your 20-day 2026 allowance are left (10 used, 2 pending).");
   });
   it("never reports a negative number left", () => {
      expect(checkAllowance({ allowance: 5, used: 7, pending: 0, requested: 1, year: 2026, typeName: "X" }).message).toContain("only 0 of your 5-day");
   });
});
