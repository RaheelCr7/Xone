import { describe, expect, it } from "vitest";
import { assignmentTimeOff, type ResourceTimeOff } from "./resourceTimeOffView";

const span = (id: number, startDate: string, endDate: string, userId = 1): ResourceTimeOff => ({ id, userId, startDate, endDate, label: "Time off", startHalf: 0, endHalf: 1 });

describe("assignment time off", () => {
   it("includes leave in the middle and touching the first assignment day, excluding other people", () => {
      const spans = [span(1, "2026-12-04", "2026-12-08"), span(2, "2026-12-10", "2026-12-12"), span(3, "2026-12-10", "2026-12-12", 2)];
      expect(assignmentTimeOff(spans, 1, "2026-12-08", "2026-12-20").map((s) => s.id)).toEqual([1, 2]);
   });

   it("does not show leave before assignment or starting on its exclusive release date", () => {
      expect(assignmentTimeOff([span(1, "2026-12-01", "2026-12-07"), span(2, "2026-12-20", "2026-12-22")], 1, "2026-12-08", "2026-12-20")).toEqual([]);
   });

   it("supports assignments with no planned release", () => {
      expect(assignmentTimeOff([span(1, "2027-01-01", "2027-01-02")], 1, "2026-12-08", null)).toHaveLength(1);
   });
});
