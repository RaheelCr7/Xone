import { describe, expect, it } from "vitest";
import { CAPABILITY_KEYS } from "./capabilities";
import { CAPABILITY_AREAS, areaCoverage, diffCapabilities } from "./capabilityCatalog";

describe("capability catalog", () => {
   it("lists every capability exactly once", () => {
      const listed = CAPABILITY_AREAS.flatMap((a) => a.items.map((i) => i.key));
      expect(new Set(listed).size).toBe(listed.length);
      expect([...listed].sort()).toEqual([...CAPABILITY_KEYS].sort());
   });

   it("gives every capability a real label and description", () => {
      for (const item of CAPABILITY_AREAS.flatMap((a) => a.items)) {
         expect(item.label.length).toBeGreaterThan(3);
         expect(item.description.length).toBeGreaterThan(10);
      }
   });
});

describe("diffCapabilities", () => {
   it("reports additions and removals", () => {
      const saved = new Set(["canViewProjects", "canUseAI"] as const);
      const draft = new Set(["canViewProjects", "canViewBench"] as const);
      expect(diffCapabilities(saved, draft)).toEqual([
         { key: "canViewBench", added: true },
         { key: "canUseAI", added: false },
      ]);
   });

   it("reports nothing when unchanged", () => {
      expect(diffCapabilities(new Set(["canUseAI"] as const), new Set(["canUseAI"] as const))).toEqual([]);
   });
});

describe("areaCoverage", () => {
   const area = CAPABILITY_AREAS[0];

   it("reports none when nothing in the area is on", () => {
      expect(areaCoverage(area, new Set())).toEqual({ on: 0, total: area.items.length, level: "none" });
   });

   it("reports some when part of the area is on", () => {
      expect(areaCoverage(area, new Set([area.items[0].key]))).toEqual({ on: 1, total: area.items.length, level: "some" });
   });

   it("reports all when every switch in the area is on", () => {
      expect(areaCoverage(area, new Set(area.items.map((i) => i.key)))).toEqual({ on: area.items.length, total: area.items.length, level: "all" });
   });

   it("ignores permissions that belong to other areas", () => {
      const other = CAPABILITY_AREAS[1].items[0].key;
      expect(areaCoverage(area, new Set([other])).level).toBe("none");
   });
});
