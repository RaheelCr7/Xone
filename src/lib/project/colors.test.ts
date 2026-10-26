import { describe, expect, it } from "vitest";
import { PROJECT_PALETTE, projectColor, projectFill } from "./colors";

describe("project colours", () => {
   it("are stable per project and always from the palette", () => {
      expect(projectColor(3)).toBe(projectColor(3));
      expect(PROJECT_PALETTE).toContain(projectColor(99));
      expect(projectFill(7)).toBe(projectColor(7).fill);
   });
   it("give every palette entry a readable ink", () => {
      for (const entry of PROJECT_PALETTE) expect(entry.ink).toMatch(/^#[0-9A-F]{6}$/i);
   });
});
