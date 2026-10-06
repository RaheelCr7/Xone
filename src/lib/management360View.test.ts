import { describe, expect, it } from "vitest";
import type { Management360Summary } from "@/lib/insights/management360";
import {
   averageWorkload,
   departmentRows,
   heroHeadline,
   needsYouItems,
   roleRows,
   scoreChip,
   scoreSegments,
   teamLeadRows,
   workloadWord,
} from "./management360View";

const OPTIONS = { dangerThresholdPercent: 60, resourcesAvailable: true, scoresAvailable: true };

function summary(overrides: { workforce?: Partial<Management360Summary["workforce"]>; performance?: Partial<Management360Summary["performance"]>; demand?: Partial<Management360Summary["demand"]> } = {}): Management360Summary {
   return {
      workforce: { totalResources: 10, fullyAllocated: 4, partiallyAvailable: 3, bench: 2, overallocated: 1, upcomingReleases: 0, ...overrides.workforce },
      performance: { orgKpiAverage: 80, onTrack: 6, caution: 2, reviewTriggered: 1, missingReviews: 1, ...overrides.performance },
      demand: { openRequests: 3, criticalRequests: 1, unmetDemand: 4, ...overrides.demand },
   };
}

describe("workloadWord", () => {
   it("maps allocation to plain words at each boundary", () => {
      expect(workloadWord(null)).toBe("Not available");
      expect(workloadWord(0)).toBe("Free");
      expect(workloadWord(1)).toBe("Has room");
      expect(workloadWord(59)).toBe("Has room");
      expect(workloadWord(60)).toBe("Good balance");
      expect(workloadWord(84)).toBe("Good balance");
      expect(workloadWord(85)).toBe("Very busy");
      expect(workloadWord(100)).toBe("Very busy");
      expect(workloadWord(101)).toBe("Overloaded");
   });
});

describe("averageWorkload", () => {
   it("averages per resource and guards an empty group", () => {
      expect(averageWorkload(250, 3)).toBe(83);
      expect(averageWorkload(0, 0)).toBeNull();
   });
});

describe("scoreChip", () => {
   it("judges only against the company threshold", () => {
      expect(scoreChip(59, 60, true)).toEqual({ text: "Low · 59%", tone: "bad" });
      expect(scoreChip(60, 60, true)).toEqual({ text: "60%", tone: "good" });
   });

   it("never turns missing or unavailable data into a score", () => {
      expect(scoreChip(null, 60, true)).toEqual({ text: "No scores", tone: "muted" });
      expect(scoreChip(90, 60, false)).toEqual({ text: "Unavailable", tone: "muted" });
   });
});

describe("group rows", () => {
   it("builds department rows with heads-up text", () => {
      const rows = departmentRows(
         [
            { departmentName: "Eng", resources: 4, totalAllocation: 440, availableCapacity: 0, bench: 1, overallocated: 2, avgKpi: 75 },
            { departmentName: "Ops", resources: 2, totalAllocation: 100, availableCapacity: 100, bench: 0, overallocated: 0, avgKpi: null },
         ],
         OPTIONS,
      );
      expect(rows[0]).toMatchObject({ name: "Eng", workloadPercent: 110, workloadWord: "Overloaded", headsUp: "1 free · 2 overloaded" });
      expect(rows[1]).toMatchObject({ workloadPercent: 50, headsUp: "Nothing to flag", avgScoreText: "No scores yet" });
   });

   it("hides workload when resource data is unavailable instead of showing a fake zero", () => {
      const [row] = departmentRows([{ departmentName: "Eng", resources: 4, totalAllocation: 0, availableCapacity: 400, bench: 4, overallocated: 0, avgKpi: null }], { ...OPTIONS, resourcesAvailable: false });
      expect(row.workloadPercent).toBeNull();
      expect(row.workloadWord).toBe("Not available");
      expect(row.headsUp).toBe("Nothing to flag");
   });

   it("builds role and team-lead rows", () => {
      const [role] = roleRows([{ roleName: "Dev", resources: 1, totalAllocation: 100, availableCapacity: 0, openDemand: 1, avgKpi: 90 }], OPTIONS);
      expect(role.headsUp).toBe("1 open request");
      const [lead] = teamLeadRows([{ teamLeadId: 7, teamLeadName: "Sam", resources: 2, totalAllocation: 160, openDemand: 0, avgKpi: 50, reviewTriggered: 1, pendingReviews: 3 }], OPTIONS);
      expect(lead).toMatchObject({ key: "tl-7", headsUp: "3 scores waiting · 1 need review" });
      expect(lead.scoreChip.tone).toBe("bad");
      const [calm] = teamLeadRows([{ teamLeadId: 8, teamLeadName: "Kim", resources: 1, totalAllocation: 100, openDemand: 0, avgKpi: 80, reviewTriggered: 0, pendingReviews: 0 }], OPTIONS);
      expect(calm.headsUp).toBe("All caught up");
   });
});

describe("needsYouItems", () => {
   it("lists only what is non-zero, most severe first", () => {
      const items = needsYouItems(summary());
      expect(items.map((i) => i.key)).toEqual(["review", "urgent", "overloaded"]);
      expect(items[0].href).toContain("performanceStatus=REVIEW_TRIGGERED");
   });

   it("leaves out zero and unavailable counts", () => {
      const items = needsYouItems(summary({ performance: { reviewTriggered: null }, demand: { criticalRequests: 0 }, workforce: { overallocated: 2 } }));
      expect(items.map((i) => i.key)).toEqual(["overloaded"]);
      expect(items[0].title).toBe("People are overloaded");
   });

   it("uses singular wording for a count of one", () => {
      expect(needsYouItems(summary())[0].title).toBe("Person needs a performance review");
   });
});

describe("heroHeadline", () => {
   it("words zero, one and many", () => {
      expect(heroHeadline(0)).toBe("Nothing needs your attention right now");
      expect(heroHeadline(1)).toBe("1 thing needs your attention");
      expect(heroHeadline(3)).toBe("3 things need your attention");
   });
});

describe("scoreSegments", () => {
   it("returns proportions that sum to 100", () => {
      const seg = scoreSegments({ orgKpiAverage: 80, onTrack: 6, caution: 3, reviewTriggered: 1, missingReviews: 0 })!;
      expect(seg.onTrack + seg.caution + seg.review).toBeCloseTo(100);
      expect(seg.onTrack).toBe(60);
   });

   it("is null when unavailable or empty", () => {
      expect(scoreSegments({ orgKpiAverage: null, onTrack: null, caution: null, reviewTriggered: null, missingReviews: null })).toBeNull();
      expect(scoreSegments({ orgKpiAverage: null, onTrack: 0, caution: 0, reviewTriggered: 0, missingReviews: 3 })).toBeNull();
   });
});
