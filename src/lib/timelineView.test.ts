import { describe, expect, it } from "vitest";
import {
   assignLanes,
   axisTicks,
   barGeometry,
   defaultFrom,
   freeFromOffset,
   groupByProject,
   itemLabel,
   mondayOnOrBefore,
   rangeLabel,
   shiftDays,
   timeOffSegments,
   type TimelineItem,
   type TimelinePerson,
} from "./timelineView";

describe("time off inside assignment bars", () => {
   const leave = [{ id: 1, startOff: 5.5, endOff: 8.5, label: "Half-day boundaries" }];
   it("preserves temporary half-day leave inside a continuing assignment", () => {
      expect(timeOffSegments({ startOff: 0, endOff: 20 }, leave, 28)).toEqual(leave);
   });
   it("clips to the assignment and visible window", () => {
      expect(timeOffSegments({ startOff: 6, endOff: 12 }, leave, 8)).toEqual([{ ...leave[0], startOff: 6, endOff: 8 }]);
   });
   it("does not overlay leave after release or before assignment", () => {
      expect(timeOffSegments({ startOff: 0, endOff: 5.5 }, leave, 28)).toEqual([]);
      expect(timeOffSegments({ startOff: 8.5, endOff: null }, leave, 28)).toEqual([]);
   });
});

describe("window math", () => {
   it("snaps to Monday", () => {
      expect(mondayOnOrBefore("2026-10-01")).toBe("2026-09-28");
      expect(mondayOnOrBefore("2026-09-28")).toBe("2026-09-28");
      expect(mondayOnOrBefore("2026-10-04")).toBe("2026-09-28");
   });

   it("starts the default window on last week's Monday", () => {
      expect(defaultFrom("2026-10-01")).toBe("2026-09-21");
   });

   it("labels a range and adds years only when crossing", () => {
      expect(rangeLabel("2026-09-21", "2026-12-12")).toBe("21 Sep to 12 Dec");
      expect(rangeLabel("2026-12-14", "2027-03-07")).toBe("14 Dec 2026 to 7 Mar 2027");
   });

   it("shifts by half the window", () => {
      expect(shiftDays(4)).toBe(14);
      expect(shiftDays(12)).toBe(42);
      expect(shiftDays(26)).toBe(91);
   });

   it("avoids overlapping partial-month and month-start labels in six-month views", () => {
      const ticks = axisTicks("2026-11-30", 26);
      expect(ticks[0]).toEqual({ off: 1, label: "Dec" });
      expect(ticks.some(tick => tick.label === "30 Nov")).toBe(false);
      for (let i = 1; i < ticks.length; i++) expect(ticks[i].off - ticks[i - 1].off).toBeGreaterThanOrEqual(14);
   });
   it("keeps a partial-month start when there is enough room before the next month", () => {
      expect(axisTicks("2026-11-05", 26)[0]).toEqual({ off: 0, label: "5 Nov" });
   });

   it("ticks weekly for short windows and monthly for the long one", () => {
      expect(axisTicks("2026-09-21", 4).map((t) => t.label)).toEqual(["21 Sep", "28 Sep", "5 Oct", "12 Oct"]);
      const monthly = axisTicks("2026-09-21", 26);
      expect(monthly[0]).toEqual({ off: 10, label: "Oct" });
      expect(monthly.slice(0, 3).map((t) => t.label)).toEqual(["Oct", "Nov", "Dec"]);
   });
});

describe("assignLanes", () => {
   it("keeps back-to-back bars in one lane", () => {
      const { laneOf, count } = assignLanes([{ id: 1, start: 0, end: 10 }, { id: 2, start: 10, end: 20 }]);
      expect(count).toBe(1);
      expect(laneOf.get(2)).toBe(0);
   });

   it("stacks overlapping bars and reuses freed lanes", () => {
      const { laneOf, count } = assignLanes([
         { id: 1, start: 0, end: 30 },
         { id: 2, start: 5, end: 15 },
         { id: 3, start: 16, end: 40 },
      ]);
      expect(count).toBe(2);
      expect([laneOf.get(1), laneOf.get(2), laneOf.get(3)]).toEqual([0, 1, 1]);
   });

   it("always has one lane", () => {
      expect(assignLanes([]).count).toBe(1);
   });
});

describe("barGeometry", () => {
   it("clips to the window", () => {
      expect(barGeometry(-10, 42, 84)).toEqual({ left: 0, width: 50 });
      expect(barGeometry(42, null, 84)).toEqual({ left: 50, width: 50 });
   });

   it("drops bars outside the window", () => {
      expect(barGeometry(-10, 0, 84)).toBeNull();
      expect(barGeometry(84, null, 84)).toBeNull();
   });
});

describe("freeFromOffset", () => {
   it("is free after the last end inside the window", () => {
      expect(freeFromOffset([20, 35], 84)).toBe(35);
   });

   it("is not free while anything has no end or runs past the window", () => {
      expect(freeFromOffset([20, null], 84)).toBeNull();
      expect(freeFromOffset([20, 90], 84)).toBeNull();
      expect(freeFromOffset([], 84)).toBeNull();
   });

   it("never starts before the window", () => {
      expect(freeFromOffset([-3], 84)).toBe(0);
   });
});

const item = (id: number, projectId: number, name: string, over: Partial<TimelineItem> = {}): TimelineItem => ({
   id, projectId, projectName: name, percent: 50, startOff: 0, endOff: null, startLabel: "1 Sep", endLabel: null, teamLead: null, startsLater: false, ...over,
});
const person = (userId: number, name: string, items: TimelineItem[]): TimelinePerson => ({
   userId, name, subtitle: "", booked: 0, items, leave: [], freeFromOff: null, freeFromLabel: null,
});

describe("groupByProject", () => {
   it("lists each person once per project with only that project's bars", () => {
      const groups = groupByProject([
         person(1, "Ana", [item(1, 7, "BPM"), item(2, 7, "BPM", { startOff: 40 }), item(3, 9, "CAB")]),
         person(2, "Bo", [item(4, 9, "CAB")]),
      ]);
      expect(groups.map((g) => g.name)).toEqual(["BPM", "CAB"]);
      expect(groups[0].people).toHaveLength(1);
      expect(groups[0].people[0].items).toHaveLength(2);
      expect(groups[1].people.map((p) => p.person.name)).toEqual(["Ana", "Bo"]);
   });
});

describe("itemLabel", () => {
   it("adds the end date only when it falls inside the window", () => {
      expect(itemLabel(item(1, 1, "BPM", { percent: 60, endOff: 30, endLabel: "21 Oct" }), 84)).toBe("BPM · 60% · ends 21 Oct");
      expect(itemLabel(item(1, 1, "BPM", { percent: 60, endOff: 120, endLabel: "21 Dec" }), 84)).toBe("BPM · 60%");
      expect(itemLabel(item(1, 1, "BPM", { percent: 60 }), 84)).toBe("BPM · 60%");
   });
});
