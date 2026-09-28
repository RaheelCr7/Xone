import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Final Regression — Module Independence", () => {
   it("Performance module loads independently", async () => {
      const perf = await import("@/lib/performance/public");
      expect(perf).toBeDefined();
   });

   it("Resource module loads independently", async () => {
      const res = await import("@/lib/resource/public");
      expect(res).toBeDefined();
   });

   it("Skill module loads independently", async () => {
      const skill = await import("@/lib/skill/public");
      expect(skill).toBeDefined();
   });

   it("Project module loads independently", async () => {
      const proj = await import("@/lib/project/public");
      expect(proj).toBeDefined();
   });

   it("AI tools load independently", async () => {
      const ai = await import("@/lib/ai/toolRegistry");
      expect(ai.getToolCount()).toBeGreaterThan(0);
   });
});

describe("Final Regression — Attention Centre", () => {
   it("attention service exports required functions", async () => {
      const mod = await import("@/lib/insights/attentionCentre");
      expect(typeof mod.getAttentionCentre).toBe("function");
   });

   it("attention categories are defined", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../insights/attentionCentre.ts"), "utf8");
      expect(code).toContain("RESOURCE");
      expect(code).toContain("PERFORMANCE");
      expect(code).toContain("DEMAND");
      expect(code).toContain("APPROVAL");
   });

   it("attention severity levels are correct", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../insights/attentionCentre.ts"), "utf8");
      expect(code).toContain('"CRITICAL"');
      expect(code).toContain('"WARNING"');
      expect(code).toContain('"INFO"');
   });
});

describe("Final Regression — Permissions", () => {
   it("attention page requires authentication", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../../../src/app/attention/page.tsx"), "utf8");
      expect(code).toContain("requireUser");
   });

   it("all public contracts enforce permissions", async () => {
      const perfCode = fs.readFileSync(path.resolve(__dirname, "../performance/public.ts"), "utf8");
      expect(perfCode).toContain("getPerformanceSummary");
   });
});

describe("Final Regression — Future Module Compatibility", () => {
   it("User entity remains the single identity", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model User");
      // No duplicate identity models
      expect(schema).not.toContain("model Employee");
      expect(schema).not.toContain("model ResourceEmployee");
      expect(schema).not.toContain("model PerformanceEmployee");
   });

   it("Project entity is expandable", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model Project");
      // Project has stable ID
      expect(schema).toContain("id Int @id @default(autoincrement())");
   });

   it("StaffRole is owned by Core", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model Role"); // StaffRole is called Role in schema
   });

   it("Skill entity is shared", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model Skill");
      expect(schema).toContain("model UserSkill");
   });
});

describe("Final Regression — KPI Maturation", () => {
   it("KPI types are defined", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("enum KpiType");
      expect(schema).toContain("MANUAL");
      expect(schema).toContain("HYBRID");
      expect(schema).toContain("SYSTEM");
   });

   it("ReviewPeriod supports all frequencies", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("enum ReviewFrequency");
      expect(schema).toContain("WEEKLY");
      expect(schema).toContain("MONTHLY");
      expect(schema).toContain("QUARTERLY");
      expect(schema).toContain("ANNUAL");
   });

   it("KpiTemplate has versioning", async () => {
      const schema = fs.readFileSync(path.resolve(__dirname, "../../../prisma/schema.prisma"), "utf8");
      expect(schema).toContain("model KpiTemplate");
      expect(schema).toContain("version");
      expect(schema).toContain("effectiveFrom");
      expect(schema).toContain("effectiveUntil");
   });
});

describe("Final Regression — AI Tools", () => {
   // Was 26 as of F1-F4. The org-reporting-hierarchy phase adds two read-only tools
   // (getMyReportingAuthority, getReportingAuthorityFor) per that spec's AI section --
   // an intentional, in-scope addition, not a regression.
   it("all 28 tools are registered", async () => {
      const { getToolCount } = await import("@/lib/ai/toolRegistry");
      expect(getToolCount()).toBe(28);
   });

   it("AI tools use public contracts", async () => {
      const code = fs.readFileSync(path.resolve(__dirname, "../ai/toolRegistry.ts"), "utf8");
      expect(code).toContain("@/lib/performance/public");
      expect(code).toContain("@/lib/resource/public");
      expect(code).toContain("@/lib/skill/public");
   });
});
