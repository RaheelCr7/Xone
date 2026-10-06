import { describe, expect, it } from "vitest";
import { CAPABILITY_KEYS } from "./capabilities";
import { CAPABILITY_AREAS, diffCapabilities } from "./capabilityCatalog";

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
