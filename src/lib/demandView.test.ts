import { describe, expect, it } from "vitest";
import {
   dueInfo,
   filterDemand,
   gapOf,
   groupByProject,
   reviewLabel,
   sortDemand,
   summarise,
   tabCounts,
   tabOf,
   type DemandRequest,
} from "./demandView";

const TODAY = "2026-10-01";
const req = (id: number, over: Partial<DemandRequest> = {}): DemandRequest => ({
   id, projectName: "BPM", teamName: null, requestedBy: "Ali", role: "Senior Engineer", needed: 2, filled: 0, allocationPercentage: 100,
   from: "2026-11-01", until: "2027-03-01", priority: "MEDIUM", status: "REQUESTED", skills: [], proposed: 0, benchMatches: null, ...over,
});

describe("tabs and gap", () => {
   it("maps statuses onto tabs", () => {
      expect(tabOf({ status: "REQUESTED" })).toBe("action");
      expect(tabOf({ status: "UNDER_REVIEW" })).toBe("progress");
      expect(tabOf({ status: "PARTIALLY_FULFILLED" })).toBe("progress");
      expect(tabOf({ status: "FULFILLED" })).toBe("done");
      expect(tabOf({ status: "REJECTED" })).toBe("closed");
      expect(tabOf({ status: "CANCELLED" })).toBe("closed");
   });

   it("never reports a negative gap", () => {
      expect(gapOf({ needed: 2, filled: 5 })).toBe(0);
      expect(gapOf({ needed: 3, filled: 1 })).toBe(2);
   });

   it("counts each tab", () => {
      expect(tabCounts([req(1), req(2, { status: "FULFILLED" }), req(3, { status: "CANCELLED" })])).toEqual({ action: 1, progress: 0, done: 1, closed: 1 });
   });
});

describe("dueInfo", () => {
   it("is late, soon or calm for open requests", () => {
      expect(dueInfo(req(1, { from: "2026-09-28" }), TODAY)).toEqual({ text: "Needed 3 days ago", tone: "late" });
      expect(dueInfo(req(1, { from: "2026-09-30" }), TODAY)).toEqual({ text: "Needed 1 day ago", tone: "late" });
      expect(dueInfo(req(1, { from: TODAY }), TODAY)).toEqual({ text: "Needed today", tone: "soon" });
      expect(dueInfo(req(1, { from: "2026-10-06" }), TODAY)).toEqual({ text: "Needed in 5 days", tone: "soon" });
      expect(dueInfo(req(1, { from: "2026-10-15" }), TODAY)?.tone).toBe("soon");
      expect(dueInfo(req(1, { from: "2026-10-16" }), TODAY)?.tone).toBe("calm");
   });

   it("is hidden for closed requests", () => {
      expect(dueInfo(req(1, { status: "FULFILLED", from: "2026-09-01" }), TODAY)).toBeNull();
   });
});

describe("filterDemand", () => {
   const all = [
      req(1, { projectName: "BPM", priority: "CRITICAL", from: "2026-10-05", benchMatches: 2 }),
      req(2, { projectName: "CAB", priority: "LOW", requestedBy: "Talha", skills: ["Flutter"], status: "UNDER_REVIEW" }),
      req(3, { projectName: "Atlas", status: "FULFILLED", filled: 2 }),
   ];

   it("shows only the chosen tab", () => {
      expect(filterDemand(all, { tab: "action", tile: null, priority: null, query: "", todayIso: TODAY }).map((r) => r.id)).toEqual([1]);
      expect(filterDemand(all, { tab: "done", tile: null, priority: null, query: "", todayIso: TODAY }).map((r) => r.id)).toEqual([3]);
   });

   it("lets a tile override the tab and ignore closed requests", () => {
      expect(filterDemand(all, { tab: "done", tile: "unmet", priority: null, query: "", todayIso: TODAY }).map((r) => r.id)).toEqual([1, 2]);
      expect(filterDemand(all, { tab: "action", tile: "bench", priority: null, query: "", todayIso: TODAY }).map((r) => r.id)).toEqual([1]);
      expect(filterDemand(all, { tab: "action", tile: "soon", priority: null, query: "", todayIso: TODAY }).map((r) => r.id)).toEqual([1]);
   });

   it("filters by priority and searches project, requester, role and skill", () => {
      expect(filterDemand(all, { tab: "progress", tile: null, priority: "CRITICAL", query: "", todayIso: TODAY })).toEqual([]);
      expect(filterDemand(all, { tab: "progress", tile: null, priority: null, query: "flutter", todayIso: TODAY }).map((r) => r.id)).toEqual([2]);
      expect(filterDemand(all, { tab: "progress", tile: null, priority: null, query: "talha", todayIso: TODAY }).map((r) => r.id)).toEqual([2]);
   });
});

describe("sortDemand", () => {
   const list = [
      req(1, { from: "2026-12-01", priority: "LOW", needed: 1 }),
      req(2, { from: "2026-10-05", priority: "MEDIUM", needed: 2 }),
      req(3, { from: "2026-11-01", priority: "CRITICAL", needed: 5 }),
   ];

   it("sorts by due date, priority or gap without mutating", () => {
      expect(sortDemand(list, "due", TODAY).map((r) => r.id)).toEqual([2, 3, 1]);
      expect(sortDemand(list, "priority", TODAY).map((r) => r.id)).toEqual([3, 2, 1]);
      expect(sortDemand(list, "gap", TODAY).map((r) => r.id)).toEqual([3, 2, 1]);
      expect(list.map((r) => r.id)).toEqual([1, 2, 3]);
   });
});

describe("groupByProject and summarise", () => {
   it("groups alphabetically and totals the open gap only", () => {
      const groups = groupByProject([req(1, { projectName: "CAB", needed: 3, filled: 1 }), req(2, { projectName: "BPM" }), req(3, { projectName: "CAB", status: "FULFILLED", needed: 2, filled: 2 })]);
      expect(groups.map((g) => g.projectName)).toEqual(["BPM", "CAB"]);
      expect(groups[1].stillNeeded).toBe(2);
   });

   it("summarises open demand", () => {
      const s = summarise([
         req(1, { priority: "CRITICAL", from: "2026-10-05", benchMatches: 1, needed: 3, filled: 1 }),
         req(2, { from: "2026-12-01" }),
         req(3, { status: "REJECTED", priority: "CRITICAL" }),
      ], TODAY);
      expect(s).toEqual({ open: 2, critical: 1, stillNeeded: 4, dueSoon: 1, benchFillable: 1 });
   });
});

describe("reviewLabel", () => {
   it("matches the next step", () => {
      expect(reviewLabel({ status: "REQUESTED", needed: 1, filled: 0 })).toBe("Start review");
      expect(reviewLabel({ status: "UNDER_REVIEW", needed: 1, filled: 0 })).toBe("Find people");
      expect(reviewLabel({ status: "FULFILLED", needed: 1, filled: 1 })).toBe("View");
   });
});
