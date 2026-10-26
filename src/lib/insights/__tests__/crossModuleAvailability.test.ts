import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getResourceScope, getPerformanceScope } from "@/lib/authorization";
import { getAuthorizedResourceContexts } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummaries } from "@/lib/performance/public";
import { getAuthorizedUserSkillsBatch } from "@/lib/skill/public";
import { executeCrossModuleQuery } from "@/lib/insights/crossModuleAnalytics";

vi.mock("@/lib/authorization", () => ({ getResourceScope: vi.fn(), getPerformanceScope: vi.fn() }));
vi.mock("@/lib/resource/public", () => ({ getAuthorizedResourceContexts: vi.fn() }));
vi.mock("@/lib/performance/public", () => ({ getAuthorizedPerformanceSummaries: vi.fn() }));
vi.mock("@/lib/skill/public", () => ({ getAuthorizedUserSkillsBatch: vi.fn() }));

const actor = { id: 1 } as Parameters<typeof executeCrossModuleQuery>[2];

describe("cross-module analytics availability", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getResourceScope).mockResolvedValue([1]);
      vi.mocked(getPerformanceScope).mockResolvedValue([1]);
      vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 1, fullName: "A", role: null, department: null }] as never);
      vi.mocked(getAuthorizedResourceContexts).mockResolvedValue(new Map([[1, {
         userId: 1, fullName: "A", roleName: null, jobTitle: null, departmentName: null, totalAllocation: 0,
         availableCapacity: 100, allocationStatus: "BENCH", currentAssignments: [], futureAssignments: [], isShared: false, upcomingReleases: [], requiresProject: true,
      }]]));
      vi.mocked(getAuthorizedPerformanceSummaries).mockResolvedValue(new Map([[1, {
         userId: 1, fullName: "A", currentScore: 0, previousScore: null,
         trend: "no_data", warningStatus: "ON_TRACK", weeklyTrend: [],
      }]]));
      vi.mocked(getAuthorizedUserSkillsBatch).mockResolvedValue(new Map());
   });

   it("keeps a genuine zero KPI when all modules are available", async () => {
      const result = await executeCrossModuleQuery({}, [1], actor);
      expect(result.status).toBe("AVAILABLE");
      expect(result.summary?.avgKpi).toBe(0);
      expect(result.results[0].kpiScore).toBe(0);
   });

   it.each([2, 40])("uses one batch per domain for %i users", async (size) => {
      const ids = Array.from({ length: size }, (_, index) => index + 1);
      vi.mocked(getResourceScope).mockResolvedValue(ids);
      vi.mocked(getPerformanceScope).mockResolvedValue(ids);
      vi.mocked(prisma.user.findMany).mockResolvedValue(ids.map((id) => ({ id, fullName: `User ${id}`, role: null, department: null })) as never);
      vi.mocked(getAuthorizedResourceContexts).mockResolvedValue(new Map(ids.map((id) => [id, {
         userId: id, fullName: `User ${id}`, roleName: null, jobTitle: null, departmentName: null,
         totalAllocation: 50, availableCapacity: 50, allocationStatus: "PARTIALLY_AVAILABLE" as const,
         currentAssignments: [{ assignmentId: id, projectId: 3, projectTeamId: 5, projectName: "Apollo", projectCode: "APOLLO", projectRole: null, allocationPercentage: 50, startDate: new Date("2026-01-01"), plannedReleaseDate: null, status: "ACTIVE", teamLeadName: null, developmentManagerName: null }], futureAssignments: [], isShared: false, upcomingReleases: [], requiresProject: true,
      }])));
      vi.mocked(getAuthorizedPerformanceSummaries).mockResolvedValue(new Map(ids.map((id) => [id, {
         userId: id, fullName: `User ${id}`, currentScore: 0, previousScore: null,
         trend: "no_data" as const, warningStatus: "ON_TRACK" as const, weeklyTrend: [],
      }])));
      vi.mocked(getAuthorizedUserSkillsBatch).mockResolvedValue(new Map(ids.map((id) => [id, [{
         skillId: 1, skillName: "TypeScript", skillCode: "TS", category: "TECHNICAL", proficiencyLevel: "ADVANCED", yearsExperience: 3, isPrimary: true,
      }]])));
      const result = await executeCrossModuleQuery({}, ids, actor);
      expect(result.summary?.matchingResources).toBe(size);
      expect(result.results[0].skills).toHaveLength(1);
      expect(getAuthorizedResourceContexts).toHaveBeenCalledOnce();
      expect(getAuthorizedPerformanceSummaries).toHaveBeenCalledOnce();
      expect(getAuthorizedUserSkillsBatch).toHaveBeenCalledOnce();
      expect(prisma.user.findMany).toHaveBeenCalledOnce();
   });

   it("preserves Resource results and marks Performance unavailable", async () => {
      vi.mocked(getAuthorizedPerformanceSummaries).mockRejectedValue(new Error("Performance down"));
      const result = await executeCrossModuleQuery({}, [1], actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.performance.status).toBe("UNAVAILABLE");
      expect(result.summary?.matchingResources).toBe(1);
      expect(result.summary?.onTrackCount).toBeNull();
   });

   it("does not pretend a Performance-filtered query has zero matches after failure", async () => {
      vi.mocked(getAuthorizedPerformanceSummaries).mockRejectedValue(new Error("Performance down"));
      const result = await executeCrossModuleQuery({ performanceStatuses: ["ON_TRACK"] }, [1], actor);
      expect(result.status).toBe("UNAVAILABLE");
      expect(result.summary).toBeNull();
   });

   it("isolates Skills failure unless the query depends on Skills", async () => {
      vi.mocked(getAuthorizedUserSkillsBatch).mockRejectedValue(new Error("Skills down"));
      const partial = await executeCrossModuleQuery({}, [1], actor);
      expect(partial.status).toBe("PARTIAL");
      expect(partial.summary?.matchingResources).toBe(1);
      const unavailable = await executeCrossModuleQuery({ skillIds: [7] }, [1], actor);
      expect(unavailable.status).toBe("UNAVAILABLE");
      expect(unavailable.summary).toBeNull();
   });

   it("marks the composition unavailable when Resource data fails", async () => {
      vi.mocked(getAuthorizedResourceContexts).mockRejectedValue(new Error("Resource down"));
      const result = await executeCrossModuleQuery({}, [1], actor);
      expect(result.status).toBe("UNAVAILABLE");
      expect(result.summary).toBeNull();
   });
});
