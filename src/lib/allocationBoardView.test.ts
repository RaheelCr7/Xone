import { describe, expect, it } from "vitest";
import {
   bookedAfter,
   remainderOf,
   collapseCards,
   datesText,
   fullTimePeople,
   leadsText,
   matchesFilters,
   resultMessage,
   sortColumnCards,
   sortRoomPeople,
   addDays,
   type BoardCard,
} from "./allocationBoardView";

function card(userId: number, percent: number, starts = false): BoardCard {
   return {
      key: `${userId}`, userId, assignmentId: userId, projectId: 1, percent, teamLeadUserId: null, teamLeadName: null,
      moveMin: "2026-10-02", releaseMin: "2026-10-02", releaseDefault: "2026-10-02", status: starts ? "PLANNED" : "ACTIVE",
      canMove: true, canRelease: true, leaves: null, starts: starts ? { on: "2026-10-08", cancelAssignmentId: 9 } : null,
   };
}

describe("matchesFilters", () => {
   const person = { name: "Sara Malik", subtitle: "Senior Developer · Backend", discipline: "BACKEND", total: 120 };
   it("matches name or role text, case-insensitively", () => {
      expect(matchesFilters(person, { query: "sara", discipline: null, overloadedOnly: false })).toBe(true);
      expect(matchesFilters(person, { query: "SENIOR dev", discipline: null, overloadedOnly: false })).toBe(true);
      expect(matchesFilters(person, { query: "zed", discipline: null, overloadedOnly: false })).toBe(false);
   });
   it("applies discipline and overloaded chips together", () => {
      expect(matchesFilters(person, { query: "", discipline: "FRONTEND", overloadedOnly: false })).toBe(false);
      expect(matchesFilters(person, { query: "", discipline: "BACKEND", overloadedOnly: true })).toBe(true);
      expect(matchesFilters({ ...person, total: 100 }, { query: "", discipline: null, overloadedOnly: true })).toBe(false);
   });
});

describe("sorting", () => {
   it("puts overloaded people first, then the bigger share, future cards last", () => {
      const totals = new Map([[1, 100], [2, 130], [3, 100], [4, 100]]);
      const names = new Map([[1, "Bea"], [2, "Zed"], [3, "Amy"], [4, "Cal"]]);
      const sorted = sortColumnCards([card(1, 50), card(3, 50), card(2, 30), card(4, 80, true)], totals, names);
      expect(sorted.map((c) => c.userId)).toEqual([2, 3, 1, 4]);
   });
   it("sorts the room strip most free first", () => {
      const sorted = sortRoomPeople([{ name: "B", total: 60 }, { name: "A", total: 0 }, { name: "C", total: 60 }]);
      expect(sorted.map((p) => p.name)).toEqual(["A", "B", "C"]);
   });
});

describe("collapseCards", () => {
   it("collapses only when it hides two or more", () => {
      const five = [1, 2, 3, 4, 5];
      expect(collapseCards(five, false)).toEqual({ shown: five, hidden: 0 });
      expect(collapseCards([...five, 6], false)).toEqual({ shown: [1, 2, 3, 4], hidden: 2 });
      expect(collapseCards([...five, 6], true).hidden).toBe(0);
   });
});

describe("numbers and text", () => {
   it("computes full-time people to one decimal", () => {
      expect(fullTimePeople([100, 50, 30])).toBe(1.8);
      expect(fullTimePeople([])).toBe(0);
   });
   it("computes the booked total after each kind of change", () => {
      expect(bookedAfter("assign", 60, 0, 50)).toBe(110);
      expect(bookedAfter("move", 100, 40, 60)).toBe(120);
      expect(bookedAfter("move", 100, 100, 50)).toBe(100);
      expect(bookedAfter("move", 130, 100, 50)).toBe(130);
      expect(bookedAfter("release", 100, 40, 0)).toBe(60);
   });
   it("words dates and leads", () => {
      expect(datesText("2026-01-05", "2026-06-30")).toBe("Jan to Jun 2026");
      expect(datesText("2025-11-01", "2026-03-01")).toBe("Nov 2025 to Mar 2026");
      expect(datesText(null, null)).toBe("");
      expect(leadsText([])).toBe("");
      expect(leadsText(["A"])).toBe("Lead: A");
      expect(leadsText(["A", "B", "C"])).toBe("Leads: A, B +1");
   });
   it("adds days across a month end", () => {
      expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
   });
   it("words results for now and for a future date", () => {
      expect(resultMessage("move", "Sara Malik", "Atlas", "2026-10-01", "2026-10-01")).toBe("Sara moved to Atlas.");
      expect(resultMessage("move", "Sara Malik", "Atlas", "2026-10-08", "2026-10-01")).toBe("Sara will move to Atlas on 8 Oct.");
      expect(resultMessage("release", "Sara Malik", "Atlas", "2026-10-08", "2026-10-01")).toBe("Sara will leave Atlas on 8 Oct.");
      expect(resultMessage("assign", "Sara Malik", "Atlas", "2026-10-01", "2026-10-01")).toBe("Sara was assigned to Atlas.");
   });
});

describe("partial move", () => {
   it("keeps the difference on the old project", () => {
      expect(remainderOf(100, 50)).toBe(50);
      expect(remainderOf(100, 100)).toBe(0);
      expect(remainderOf(60, 80)).toBe(0);
      expect(remainderOf(60, Number.NaN)).toBe(0);
   });

   it("says so in the confirmation message", () => {
      expect(resultMessage("move", "Ana Ruiz", "CAB", "2026-10-01", "2026-10-01", { projectName: "BPM", percent: 50 }))
         .toBe("Ana now splits time: 50% stays on BPM, the rest is on CAB.");
      expect(resultMessage("move", "Ana Ruiz", "CAB", "2026-10-10", "2026-10-01", { projectName: "BPM", percent: 50 }))
         .toBe("Ana will split from 10 Oct: 50% stays on BPM, the rest moves to CAB.");
      expect(resultMessage("move", "Ana Ruiz", "CAB", "2026-10-01", "2026-10-01", { projectName: "BPM", percent: 0 })).toBe("Ana moved to CAB.");
   });
});
