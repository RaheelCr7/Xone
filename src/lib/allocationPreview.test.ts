import { describe, expect, it } from "vitest";
import { previewAllocation, quickPercents, type PreviewItem } from "./allocationPreview";

const now: PreviewItem[] = [{ projectId: 1, name: "Artea", percent: 60 }];

describe("previewAllocation", () => {
   it("returns the current allocation when nothing is chosen", () => {
      expect(previewAllocation(now, null)).toEqual({ items: now, total: 60, free: 40, note: null });
   });

   it("adds an assignment to free capacity", () => {
      const result = previewAllocation(now, { mode: "assign", projectId: 2, name: "CFG", percent: 40 });
      expect(result.items.map((i) => [i.name, i.percent])).toEqual([["Artea", 60], ["CFG", 40]]);
      expect(result.total).toBe(100);
      expect(result.free).toBe(0);
      expect(result.note).toBeNull();
   });

   it("warns when an assignment goes over 100%", () => {
      const result = previewAllocation(now, { mode: "assign", projectId: 2, name: "CFG", percent: 60 }, "Talha");
      expect(result.total).toBe(120);
      expect(result.note).toContain("over 100%");
   });

   it("moves part of an allocation and keeps the remainder on the old project", () => {
      const result = previewAllocation(now, { mode: "move", fromProjectId: 1, toProjectId: 2, toName: "CFG", percent: 20 }, "Talha");
      expect(result.items.map((i) => [i.name, i.percent])).toEqual([["Artea", 40], ["CFG", 20]]);
      expect(result.total).toBe(60);
      expect(result.note).toBe("Talha stays on Artea at 40% after the move.");
   });

   it("moves everything and drops the old project", () => {
      const result = previewAllocation(now, { mode: "move", fromProjectId: 1, toProjectId: 2, toName: "CFG", percent: 60 });
      expect(result.items.map((i) => i.name)).toEqual(["CFG"]);
      expect(result.note).toBeNull();
   });

   it("never moves more than the source holds", () => {
      const result = previewAllocation(now, { mode: "move", fromProjectId: 1, toProjectId: 2, toName: "CFG", percent: 90 });
      expect(result.items).toEqual([{ projectId: 2, name: "CFG", percent: 60 }]);
   });

   it("releases a project", () => {
      const two = [...now, { projectId: 2, name: "CFG", percent: 40 }];
      const result = previewAllocation(two, { mode: "release", fromProjectId: 2 });
      expect(result.items).toEqual(now);
      expect(result.free).toBe(40);
   });

   it("does not mutate its input", () => {
      previewAllocation(now, { mode: "assign", projectId: 1, name: "Artea", percent: 10 });
      expect(now[0].percent).toBe(60);
   });
});

describe("quickPercents", () => {
   it("offers half and all", () => {
      expect(quickPercents(60)).toEqual([30, 60]);
      expect(quickPercents(100)).toEqual([50, 100]);
   });
   it("collapses when the range is tiny", () => {
      expect(quickPercents(5)).toEqual([5]);
   });
});
