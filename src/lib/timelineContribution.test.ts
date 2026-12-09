import { describe, expect, it } from "vitest";
import { assignmentContribution, contributionNumber, timelineWorkingOffsets } from "./timelineContribution";

const working = timelineWorkingOffsets("2026-12-07", 28, new Set(), [1, 2, 3, 4, 5]);
const assignment = { startOff: 0, endOff: null, percent: 50 };

describe("assignment contribution", () => {
   it("deducts a week's leave before applying a part-time project allocation", () => {
      const result = assignmentContribution(assignment, [{ startOff: 0, endOff: 7 }], working, 28);
      expect(result).toEqual({ workingDays: 20, leaveDays: 5, availableDays: 15, plannedDays: 10, contributionDays: 7.5, leavePercent: 25, availablePercent: 75, contributionPercent: 37.5 });
   });

   it("counts half days, including a return in the afternoon", () => {
      const result = assignmentContribution({ ...assignment, percent: 100 }, [{ startOff: 1.5, endOff: 3.5 }], working, 28);
      expect(result.leaveDays).toBe(2);
      expect(result.contributionDays).toBe(18);
   });

   it("clips totals to the assignment and selected window, excluding leave after release", () => {
      const result = assignmentContribution({ startOff: 2, endOff: 4, percent: 100 }, [{ startOff: -3, endOff: 3 }, { startOff: 4, endOff: 10 }], working, 28);
      expect(result).toMatchObject({ workingDays: 2, leaveDays: 1, availableDays: 1, contributionDays: 1, contributionPercent: 50 });
      expect(assignmentContribution({ startOff: -20, endOff: 40, percent: 100 }, [], working, 28).workingDays).toBe(20);
   });

   it("counts overlapping approved periods once and combines opposite half days", () => {
      const result = assignmentContribution(assignment, [{ startOff: 0, endOff: 0.5 }, { startOff: 0.5, endOff: 1 }, { startOff: 0, endOff: 1 }], working, 28);
      expect(result.leaveDays).toBe(1);
      expect(result.availableDays).toBe(19);
   });

   it("excludes company holidays and non-working days from both planned days and leave", () => {
      const offsets = timelineWorkingOffsets("2026-12-07", 7, new Set(["2026-12-09"]), [1, 2, 3, 4, 5]);
      const result = assignmentContribution(assignment, [{ startOff: 2, endOff: 3 }, { startOff: 5, endOff: 7 }], offsets, 7);
      expect(offsets).toEqual([0, 1, 3, 4]);
      expect(result).toMatchObject({ workingDays: 4, leaveDays: 0, contributionDays: 2 });
   });

   it("respects a custom working week", () => {
      expect(timelineWorkingOffsets("2026-12-07", 7, new Set(), [7, 1, 2, 3, 4])).toEqual([0, 1, 2, 3, 6]);
   });

   it("handles an entirely absent person and a window with no working days", () => {
      expect(assignmentContribution(assignment, [{ startOff: -5, endOff: 40 }], working, 28)).toMatchObject({ contributionDays: 0, contributionPercent: 0, leavePercent: 100 });
      expect(assignmentContribution({ startOff: 5, endOff: 7, percent: 100 }, [], working, 28)).toMatchObject({ workingDays: 0, leavePercent: 0, availablePercent: 0, contributionPercent: 0 });
   });

   it("shows useful decimal day equivalents for fractional allocations", () => {
      expect(contributionNumber(assignmentContribution({ ...assignment, percent: 33 }, [{ startOff: 0, endOff: 0.5 }], working, 28).contributionDays)).toBe("6.44");
   });
});
