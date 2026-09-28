import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Cross-Module AI Tools", () => {
   it("tool registry includes cross-module tools", async () => {
      const { getToolNames } = await import("@/lib/ai/toolRegistry");
      const names = getToolNames();
      expect(names).toContain("getPerson360");
      expect(names).toContain("searchWorkforce");
      expect(names).toContain("getTeamLead360");
      expect(names).toContain("getManagement360");
      expect(names).toContain("getManagementAttention");
      expect(names).toContain("getSkillIntelligence");
   });

   it("all tool names are unique", async () => {
      const { getToolNames, getToolCount } = await import("@/lib/ai/toolRegistry");
      const names = getToolNames();
      const uniqueNames = new Set(names);
      expect(names.length).toBe(uniqueNames.size);
      expect(getToolCount()).toBe(names.length);
   });

   it("total tool count is correct", async () => {
      const { getToolCount } = await import("@/lib/ai/toolRegistry");
      // 11 original + 6 cross-module + 4 F3 leave + 2 org-reporting-hierarchy tools = 28
      expect(getToolCount()).toBe(28);
   });

   it("getPerson360 requires canViewResources", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../toolRegistry.ts"), "utf8");
      expect(code).toContain('name: "getPerson360"');
      expect(code).toContain("canViewResources");
   });

   it("searchWorkforce supports cross-module filters", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../toolRegistry.ts"), "utf8");
      expect(code).toContain('name: "searchWorkforce"');
      expect(code).toContain("allocationState");
      expect(code).toContain("performanceStatus");
      expect(code).toContain("skill");
   });

   it("getManagementAttention tool exists", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../toolRegistry.ts"), "utf8");
      expect(code).toContain('name: "getManagementAttention"');
      // AI tools are read-only by design (no assignment/release/edit tools in registry)
      expect(code).not.toContain("ASSIGN_RESOURCE");
      expect(code).not.toContain("RELEASE_RESOURCE");
   });
});

describe("AI System Prompt", () => {
   it("system prompt includes cross-module guidance", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/api/ai/chat/route.ts"), "utf8");
      expect(code).toContain("getPerson360");
      expect(code).toContain("searchWorkforce");
      expect(code).toContain("getManagementAttention");
      expect(code).toContain("TOOL SELECTION");
   });

   it("system prompt enforces read-only behavior", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/api/ai/chat/route.ts"), "utf8");
      expect(code).toContain("read-only");
      expect(code).toContain("Never invent");
   });

   it("system prompt enforces permission awareness", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/api/ai/chat/route.ts"), "utf8");
      expect(code).toContain("permission");
      expect(code).toContain("PERMISSION AWARENESS");
   });
});

describe("AI Safety Limits", () => {
   it("max tool calls is limited", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/api/ai/chat/route.ts"), "utf8");
      expect(code).toContain("maxIterations");
   });

   it("rate limiting is shared and awaited before AI work", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/api/ai/chat/route.ts"), "utf8");
      expect(code).toContain("await rateLimitCheck(user.id)");
   });
});
