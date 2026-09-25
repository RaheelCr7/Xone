import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getForecastUsers } from "@/lib/resourceForecastServer";
import { getAuthorizedPerformanceSummaries } from "@/lib/performance/public";
import { getDemandStats } from "@/lib/resourceRequests";
import { getManagement360 } from "@/lib/insights/management360";

vi.mock("@/lib/auth", () => ({ hasCapability: vi.fn(() => true) }));
vi.mock("@/lib/resourceForecastServer", () => ({ getForecastUsers: vi.fn() }));
vi.mock("@/lib/performance/public", () => ({ getAuthorizedPerformanceSummaries: vi.fn() }));
vi.mock("@/lib/resourceRequests", () => ({ getDemandStats: vi.fn() }));

const actor = { id: 1 } as Parameters<typeof getManagement360>[0];

function fixture(size: number, withAssignments = false) {
   const users = Array.from({ length: size }, (_, index) => ({
      id: index + 1, fullName: `User ${index + 1}`, isActive: true, roleId: 1,
      role: { id: 1, name: "Engineer" }, department: { id: 1, name: "Delivery" },
   }));
   vi.mocked(prisma.user.findMany).mockResolvedValue(users as never);
   vi.mocked(getForecastUsers).mockResolvedValue(users.map((user) => ({
      userId: user.id,
      assignments: withAssignments ? [{ allocationPercentage: 50, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", projectId: 3, projectName: "Apollo" }] : [],
   })) as never);
   vi.mocked(getAuthorizedPerformanceSummaries).mockResolvedValue(new Map(users.map((user) => [user.id, {
      userId: user.id, fullName: user.fullName, currentScore: 0, previousScore: null,
      trend: "no_data" as const, warningStatus: null, weeklyTrend: [],
   }])));
   vi.mocked(getDemandStats).mockResolvedValue({ openRequests: 0, criticalRequests: 0, unmetDemand: 0 } as never);
}

describe("Management 360 bounded composition and failure isolation", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.resourceRequest.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.projectTeam.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([] as never);
   });

   it.each([2, 40])("keeps domain and database call counts constant for %i users", async (size) => {
      fixture(size, true);
      const result = await getManagement360(actor);
      expect(result.status).toBe("AVAILABLE");
      expect(result.summary.workforce.totalResources).toBe(size);
      expect(result.summary.workforce.partiallyAvailable).toBe(size);
      expect(result.summary.performance.orgKpiAverage).toBe(0);
      expect(getAuthorizedPerformanceSummaries).toHaveBeenCalledOnce();
      expect(getForecastUsers).toHaveBeenCalledOnce();
      expect(prisma.projectResourceAssignment.findMany).toHaveBeenCalledOnce();
      expect(prisma.weeklyScore.findMany).toHaveBeenCalledOnce();
   });

   it("reports Performance unavailable while preserving valid Resource and Demand zeros", async () => {
      fixture(2);
      vi.mocked(getAuthorizedPerformanceSummaries).mockRejectedValue(new Error("Performance down"));
      const result = await getManagement360(actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.performance.status).toBe("UNAVAILABLE");
      expect(result.summary.performance.onTrack).toBeNull();
      expect(result.summary.performance.orgKpiAverage).toBeNull();
      expect(result.summary.workforce.bench).toBe(2);
      expect(result.summary.demand.openRequests).toBe(0);
   });

   it("reports Resource unavailable without turning workforce into a healthy zero", async () => {
      fixture(2);
      vi.mocked(getForecastUsers).mockRejectedValue(new Error("Resource down"));
      const result = await getManagement360(actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.resource.status).toBe("UNAVAILABLE");
      expect(result.summary.workforce.bench).toBeNull();
      expect(result.summary.performance.orgKpiAverage).toBe(0);
   });

   it("isolates Demand and team-comparison failures", async () => {
      fixture(2);
      vi.mocked(getDemandStats).mockRejectedValue(new Error("Demand down"));
      vi.mocked(prisma.projectTeam.findMany).mockRejectedValue(new Error("Teams down"));
      const result = await getManagement360(actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.demand.status).toBe("UNAVAILABLE");
      expect(result.availability.team.status).toBe("UNAVAILABLE");
      expect(result.summary.demand.openRequests).toBeNull();
      expect(result.summary.workforce.bench).toBe(2);
   });
});
