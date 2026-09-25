import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Cross-Module Analytics", () => {
   it("exports required functions", async () => {
      const mod = await import("@/lib/insights/crossModuleAnalytics");
      expect(typeof mod.executeCrossModuleQuery).toBe("function");
      expect(typeof mod.getAllActiveUserIds).toBe("function");
      expect(typeof mod.getTeamLeadScopeUserIds).toBe("function");
   });

   it("exports filter type", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../crossModuleAnalytics.ts"), "utf8");
      expect(code).toContain("interface CrossModuleFilter");
      expect(code).toContain("interface CrossModuleResult");
      expect(code).toContain("interface AnalyticsSummary");
   });

   it("uses public contracts not internal services", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../crossModuleAnalytics.ts"), "utf8");
      expect(code).toContain("@/lib/performance/public");
      expect(code).toContain("@/lib/resource/public");
      expect(code).toContain("@/lib/skill/public");
      // Should NOT import internal services
      expect(code).not.toContain("@/lib/scoring");
      expect(code).not.toContain("@/lib/dashboard");
   });

   it("filter covers all required dimensions", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../crossModuleAnalytics.ts"), "utf8");
      // Resource filters
      expect(code).toContain("allocationStates");
      expect(code).toContain("benchOnly");
      expect(code).toContain("overallocatedOnly");
      expect(code).toContain("projectIds");
      // Performance filters
      expect(code).toContain("performanceStatuses");
      expect(code).toContain("minPerformanceScore");
      // Skill filters
      expect(code).toContain("skillIds");
      expect(code).toContain("minSkillProficiency");
      // Project filters
      expect(code).toContain("projectIds");
   });
});

describe("Analytics Page", () => {
   it("analytics page requires proper capability", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/analytics/workforce-performance/page.tsx"), "utf8");
      expect(code).toContain("canViewResources");
      expect(code).toContain("canViewForecast");
   });
});

describe("Permission Enforcement", () => {
   it("analytics functions are defined", async () => {
      const mod = await import("@/lib/insights/crossModuleAnalytics");
      expect(typeof mod.getTeamLeadScopeUserIds).toBe("function");
      expect(typeof mod.getAllActiveUserIds).toBe("function");
      expect(typeof mod.executeCrossModuleQuery).toBe("function");
   });

   it("filter interface supports scope intersection", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../crossModuleAnalytics.ts"), "utf8");
      // Filter supports all required dimensions
      expect(code).toContain("scopeUserIds");
      expect(code).toContain("allocationStates");
      expect(code).toContain("performanceStatuses");
   });
});
