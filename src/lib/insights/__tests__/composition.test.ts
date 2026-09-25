import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Team Lead 360 Composition", () => {
   it("exports required functions", async () => {
      const mod = await import("@/lib/insights/teamLead360");
      expect(typeof mod.getTeamLead360).toBe("function");
   });

   it("exports TeamLead360Summary type", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../teamLead360.ts"), "utf8");
      expect(code).toContain("interface TeamLead360Summary");
      expect(code).toContain("interface TeamMemberSummary");
      expect(code).toContain("interface AttentionItem");
   });

   it("uses public contracts for Performance and Resource data", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../teamLead360.ts"), "utf8");
      // Should use public contracts
      expect(code).toContain("@/lib/performance/public");
      expect(code).toContain("@/lib/resourceTeams");
      // Should NOT import Performance internal services
      expect(code).not.toContain("@/lib/scoring");
      expect(code).not.toContain("@/lib/dashboard");
   });
});

describe("Management 360 Composition", () => {
   it("exports required functions", async () => {
      const mod = await import("@/lib/insights/management360");
      expect(typeof mod.getManagement360).toBe("function");
   });

   it("exports Management360Summary type", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../management360.ts"), "utf8");
      expect(code).toContain("interface Management360Summary");
      expect(code).toContain("interface DepartmentBreakdown");
      expect(code).toContain("interface RoleBreakdown");
      expect(code).toContain("interface TeamLeadComparison");
   });

   it("uses public contracts not internal services", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../management360.ts"), "utf8");
      expect(code).toContain("@/lib/performance/public");
      expect(code).toContain("@/lib/resourceForecastServer");
      expect(code).toContain("getAuthorizedPerformanceSummaries");
   });
});

describe("Attention Item Determinism", () => {
   it("attention severity levels are fixed", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../teamLead360.ts"), "utf8");
      expect(code).toContain('"CRITICAL"');
      expect(code).toContain('"WARNING"');
      expect(code).toContain('"INFO"');
   });

   it("attention categories are domain-separated", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../teamLead360.ts"), "utf8");
      expect(code).toContain('"RESOURCE"');
      expect(code).toContain('"PERFORMANCE"');
      expect(code).toContain('"DEMAND"');
   });
});

describe("Permission Separation", () => {
   it("TL 360 requires resource view capability", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/team/360/page.tsx"), "utf8");
      expect(code).toContain("canViewResources");
   });

   it("Management 360 requires forecast/capacity capability", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../../src/app/admin/management-360/page.tsx"), "utf8");
      expect(code).toContain("canViewForecast");
      expect(code).toContain("canViewCapacity");
   });
});
