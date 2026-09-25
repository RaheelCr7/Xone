import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getTeamsLedByUser } from "@/lib/resourceTeams";
import { getAuthorizedPerformanceSummaries, getPendingPerformanceReviews } from "@/lib/performance/public";
import { getAuthorizedUserSkillsBatch } from "@/lib/skill/public";
import { getTeamLead360 } from "@/lib/insights/teamLead360";

vi.mock("@/lib/auth", () => ({ hasCapability: vi.fn(() => true) }));
vi.mock("@/lib/resourceTeams", () => ({ getTeamsLedByUser: vi.fn() }));
vi.mock("@/lib/performance/public", () => ({ getAuthorizedPerformanceSummaries: vi.fn(), getPendingPerformanceReviews: vi.fn() }));
vi.mock("@/lib/skill/public", () => ({ getAuthorizedUserSkillsBatch: vi.fn() }));

const actor = { id: 9 } as Parameters<typeof getTeamLead360>[0];

function fixture(size: number) {
   const ids = Array.from({ length: size }, (_, index) => index + 1);
   const assignments = ids.map((id) => ({
      id, userId: id, projectTeamId: 5, allocationPercentage: 50, status: "ACTIVE",
      startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null,
      user: { id, fullName: `User ${id}`, role: { name: "Engineer" }, department: { name: "Delivery" } },
      project: { id: 3, name: "Apollo" }, projectTeam: { id: 5 },
   }));
   vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValueOnce(assignments as never).mockResolvedValueOnce(assignments as never);
   vi.mocked(getAuthorizedPerformanceSummaries).mockResolvedValue(new Map(ids.map((id) => [id, {
      userId: id, fullName: `User ${id}`, currentScore: 0, previousScore: null,
      trend: "no_data" as const, warningStatus: "ON_TRACK" as const, weeklyTrend: [],
   }])));
   vi.mocked(getAuthorizedUserSkillsBatch).mockResolvedValue(new Map(ids.map((id) => [id, [{
      skillId: 1, skillName: "TypeScript", skillCode: "TS", category: "TECHNICAL",
      proficiencyLevel: "ADVANCED", yearsExperience: 3, isPrimary: true,
   }]])));
}

describe("Team Lead 360 batched composition", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getTeamsLedByUser).mockResolvedValue([{ id: 5 }] as never);
      vi.mocked(prisma.resourceRequest.count).mockResolvedValue(0);
      vi.mocked(prisma.projectResourceAssignment.count).mockResolvedValue(0);
      vi.mocked(getPendingPerformanceReviews).mockResolvedValue(0);
   });

   it.each([2, 40])("uses constant domain and database calls for %i members", async (size) => {
      fixture(size);
      const result = await getTeamLead360(actor);
      expect(result.status).toBe("AVAILABLE");
      expect(result.summary.teamSize).toBe(size);
      expect(result.summary.teamKpiAverage).toBe(0);
      expect(result.summary.members.every((member) => member.primarySkills.includes("TypeScript"))).toBe(true);
      expect(prisma.projectResourceAssignment.findMany).toHaveBeenCalledTimes(2);
      expect(getAuthorizedPerformanceSummaries).toHaveBeenCalledOnce();
      expect(getAuthorizedUserSkillsBatch).toHaveBeenCalledOnce();
      expect(getPendingPerformanceReviews).toHaveBeenCalledOnce();
   });

   it("preserves Resource members when Skills are unavailable", async () => {
      fixture(2);
      vi.mocked(getAuthorizedUserSkillsBatch).mockRejectedValue(new Error("Skills down"));
      const result = await getTeamLead360(actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.skills.status).toBe("UNAVAILABLE");
      expect(result.summary.members).toHaveLength(2);
      expect(result.summary.teamKpiAverage).toBe(0);
   });

   it("keeps Resource metrics while marking Performance unavailable", async () => {
      fixture(2);
      vi.mocked(getAuthorizedPerformanceSummaries).mockRejectedValue(new Error("Performance down"));
      const result = await getTeamLead360(actor);
      expect(result.status).toBe("PARTIAL");
      expect(result.availability.performance.status).toBe("UNAVAILABLE");
      expect(result.summary.teamSize).toBe(2);
      expect(result.summary.onTrackCount).toBeNull();
   });
});
