import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Public Contract Module Structure", () => {
   it("Performance public module loads", async () => {
      const mod = await import("@/lib/performance/public");
      expect(typeof mod.getPerformanceSummary).toBe("function");
      expect(typeof mod.getTeamPerformance).toBe("function");
      expect(typeof mod.getPerformanceHistory).toBe("function");
      expect(typeof mod.getPendingPerformanceReviews).toBe("function");
      expect(typeof mod.getPerformanceWarnings).toBe("function");
   });

   it("Resource public module loads", async () => {
      const mod = await import("@/lib/resource/public");
      expect(typeof mod.getResourceContext).toBe("function");
      expect(typeof mod.getResourceAvailability).toBe("function");
      expect(typeof mod.getResourceAssignments).toBe("function");
      expect(typeof mod.getUpcomingResourceReleases).toBe("function");
      expect(typeof mod.getResourceCapacitySummary).toBe("function");
      expect(typeof mod.getResourceHistory).toBe("function");
   });

   it("Skill public module loads", async () => {
      const mod = await import("@/lib/skill/public");
      expect(typeof mod.getUserSkills).toBe("function");
      expect(typeof mod.searchUsersBySkill).toBe("function");
      expect(typeof mod.getSkillSummary).toBe("function");
   });

   it("Project public module loads", async () => {
      const mod = await import("@/lib/project/public");
      expect(typeof mod.getProjectReference).toBe("function");
      expect(typeof mod.searchProjectReferences).toBe("function");
      expect(typeof mod.getProjectsForUser).toBe("function");
   });
});

describe("Module Boundary Compliance", () => {
   it("Performance public does not reference resource internals", async () => {
      const perfCode = fs.readFileSync(path.resolve(__dirname, "../performance/public.ts"), "utf8");
      expect(perfCode).not.toContain("resource/internal");
      expect(perfCode).not.toContain("ProjectResourceAssignment");
   });

   it("Resource public does not reference performance internals", async () => {
      const resCode = fs.readFileSync(path.resolve(__dirname, "../resource/public.ts"), "utf8");
      expect(resCode).not.toContain("performance/internal");
      expect(resCode).not.toContain("WeeklyScore");
   });

   it("Performance uses prisma and own services only", async () => {
      const perfCode = fs.readFileSync(path.resolve(__dirname, "../performance/public.ts"), "utf8");
      expect(perfCode).toContain("@/lib/prisma");
      expect(perfCode).toContain("@/lib/dashboard");
   });
});

describe("Public Contract Type Exports", () => {
   it("Performance exports PerformanceSummary type", async () => {
      const perfCode = fs.readFileSync(path.resolve(__dirname, "../performance/public.ts"), "utf8");
      expect(perfCode).toContain("interface PerformanceSummary");
      expect(perfCode).toContain("interface TeamPerformanceEntry");
      expect(perfCode).toContain("interface PerformanceHistoryEntry");
   });

   it("Resource exports ResourceContext type", async () => {
      const resCode = fs.readFileSync(path.resolve(__dirname, "../resource/public.ts"), "utf8");
      expect(resCode).toContain("interface ResourceContext");
      expect(resCode).toContain("interface ResourceAssignmentRef");
      expect(resCode).toContain("interface ResourceHistoryEntry");
   });

   it("Skill exports UserSkillView type", async () => {
      const skillCode = fs.readFileSync(path.resolve(__dirname, "../skill/public.ts"), "utf8");
      expect(skillCode).toContain("interface UserSkillView");
      expect(skillCode).toContain("interface SkillSummary");
   });

   it("Project exports ProjectReference type", async () => {
      const projCode = fs.readFileSync(path.resolve(__dirname, "../project/public.ts"), "utf8");
      expect(projCode).toContain("interface ProjectReference");
   });
});
