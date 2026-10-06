import { describe, expect, it } from "vitest";
import { projectHealth, projectTimeline } from "./projectHealth";

const now = new Date("2026-10-01T10:00:00Z");
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const base = { status: "ACTIVE", startDate: d("2026-08-01"), expectedEndDate: d("2026-12-30"), hasDevelopmentManager: true, teamLeadCount: 2 };

describe("projectHealth", () => {
   it("puts a fully set up active project on track", () => {
      expect(projectHealth(base, now)).toEqual({ group: "ontrack", reasons: [] });
   });

   it("flags missing leadership on planned and active projects", () => {
      expect(projectHealth({ ...base, status: "PLANNED", hasDevelopmentManager: false, teamLeadCount: 0 }, now)).toEqual({
         group: "attention",
         reasons: ["No development manager", "No team lead"],
      });
   });

   it("does not flag leadership on finished projects", () => {
      expect(projectHealth({ ...base, status: "COMPLETED", hasDevelopmentManager: false, teamLeadCount: 0 }, now).group).toBe("other");
   });

   it("flags a passed end date and one ending within a week", () => {
      expect(projectHealth({ ...base, expectedEndDate: d("2026-09-25") }, now).reasons).toEqual(["Planned end passed 6 days ago"]);
      expect(projectHealth({ ...base, expectedEndDate: d("2026-10-05") }, now).reasons).toEqual(["Ends in 4 days"]);
      expect(projectHealth({ ...base, expectedEndDate: d("2026-10-20") }, now).group).toBe("ontrack");
   });

   it("keeps a ready planned or on-hold project in the other group", () => {
      expect(projectHealth({ ...base, status: "PLANNED" }, now).group).toBe("other");
      expect(projectHealth({ ...base, status: "ON_HOLD" }, now).group).toBe("other");
   });
});

describe("projectTimeline", () => {
   it("reports the day within the plan", () => {
      const t = projectTimeline(d("2026-08-01"), d("2026-11-29"), now);
      expect(t.note).toBe("Day 61 of 120 · 59 days left");
      expect(Math.round(t.percent)).toBe(51);
   });

   it("handles future, overdue and missing dates", () => {
      expect(projectTimeline(d("2026-10-11"), d("2026-12-01"), now).note).toBe("Starts in 10 days");
      expect(projectTimeline(d("2026-06-01"), d("2026-09-01"), now).note).toBe("Planned end passed 30 days ago");
      expect(projectTimeline(null, null, now)).toEqual({ percent: 0, note: "Dates not set" });
      expect(projectTimeline(d("2026-09-21"), null, now).note).toBe("Started 10 days ago · no end date set");
   });
});
