import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_TOOLS, executeAITool } from "@/lib/ai/toolRegistry";
import { getAuthorizedResourceContext, getAuthorizedResourceHistory } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import type { UserWithRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchResources } from "@/lib/resourceCandidateScoring";

vi.mock("@/lib/resource/public", () => ({
   getAuthorizedResourceContext: vi.fn(),
   getAuthorizedResourceHistory: vi.fn(),
}));
vi.mock("@/lib/performance/public", () => ({ getAuthorizedPerformanceSummary: vi.fn() }));
vi.mock("@/lib/skill/public", () => ({ getAuthorizedUserSkills: vi.fn() }));
vi.mock("@/lib/authorization", () => ({ getResourceScope: vi.fn(async () => [2]), getPerformanceScope: vi.fn(async () => [2]) }));
vi.mock("@/lib/resourceCandidateScoring", () => ({ searchResources: vi.fn(async () => [{ id: 2, fullName: "A Person", departmentName: "Engineering", currentAllocation: 0, availableCapacity: 100 }]) }));

const root = { id: 1, isSuperAdmin: true, adminRole: null } as UserWithRole;
const person = {
   fullName: "A Person", roleName: "Engineer", departmentName: "Engineering",
   totalAllocation: 0, availableCapacity: 100, allocationStatus: "BENCH",
   currentAssignments: [], upcomingReleases: [],
};

describe("AI input and availability truthfulness", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getAuthorizedResourceContext).mockResolvedValue(person as never);
      vi.mocked(getAuthorizedResourceHistory).mockResolvedValue([] as never);
      vi.mocked(getAuthorizedUserSkills).mockResolvedValue([] as never);
      vi.mocked(getAuthorizedPerformanceSummary).mockResolvedValue({ currentScore: 0, trend: "stable", warningStatus: "ON_TRACK" } as never);
   });

   it("keeps a genuine zero Performance score", async () => {
      const response = await executeAITool("getPerson360", { userId: 2 }, { user: root });
      expect(response.error).toBeUndefined();
      expect(response.result).toMatchObject({ performance: { currentScore: "0%" } });
   });

   it("marks optional dependencies unavailable instead of showing empty data", async () => {
      vi.mocked(getAuthorizedUserSkills).mockRejectedValueOnce(new Error("skills down"));
      vi.mocked(getAuthorizedResourceHistory).mockRejectedValueOnce(new Error("history down"));
      vi.mocked(getAuthorizedPerformanceSummary).mockRejectedValueOnce(new Error("performance down"));
      const response = await executeAITool("getPerson360", { userId: 2 }, { user: root });
      expect(response.result).toMatchObject({
         skills: { status: "UNAVAILABLE" },
         performance: { status: "UNAVAILABLE" },
         projectHistory: { status: "UNAVAILABLE" },
      });
   });

   it("rejects removed misleading inputs rather than silently ignoring them", async () => {
      const workforce = AI_TOOLS.find((tool) => tool.name === "searchWorkforce")!;
      const lead = AI_TOOLS.find((tool) => tool.name === "getTeamLead360")!;
      expect((workforce.inputSchema as { properties: Record<string, unknown> }).properties).not.toHaveProperty("projectName");
      expect((workforce.inputSchema as { properties: Record<string, unknown> }).properties).not.toHaveProperty("skill");
      expect((lead.inputSchema as { properties: Record<string, unknown> }).properties).not.toHaveProperty("teamLeadId");
      const response = await executeAITool("getTeamLead360", { teamLeadId: 99 }, { user: root });
      expect(response.error).toContain("Unknown tool argument");
   });

   it("resolves the advertised department filter before the bounded Resource search", async () => {
      vi.mocked(prisma.department.findUnique).mockResolvedValue({ id: 3 } as never);
      const response = await executeAITool("searchResources", { department: "Engineering" }, { user: root });
      expect(response.error).toBeUndefined();
      expect(searchResources).toHaveBeenCalledWith(expect.objectContaining({ departmentId: 3 }));
      expect(response.result).toMatchObject([{ id: 2, department: "Engineering" }]);
   });
});
