import { beforeEach, describe, expect, it, vi } from "vitest";
import { getEmployeeHome } from "@/lib/insights/employeeHome";
import { getLeadershipProjects } from "@/lib/projectMembership";
import { resolveEffectiveResourceContext } from "@/lib/resource/effectiveContext";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/projectMembership", () => ({ getLeadershipProjects: vi.fn() }));
vi.mock("@/lib/resource/effectiveContext", () => ({ resolveEffectiveResourceContext: vi.fn() }));
vi.mock("@/lib/leave/availability", () => ({ resolveUserAvailability: vi.fn(async () => ({ status: "AVAILABLE" })) }));
vi.mock("@/lib/scoring", () => ({ findCurrentReviewPeriod: vi.fn(async () => null) }));
vi.mock("@/lib/insights/attentionCentre", () => ({ getAttentionCentre: vi.fn(async () => ({ critical: [], warnings: [], info: [] })) }));
vi.mock("@/lib/auth", () => ({ hasCapability: vi.fn(() => false) }));

const user = { id: 163 } as UserWithRole;
beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(resolveEffectiveResourceContext).mockResolvedValue({ isBench: true, requiresProject: true, isShared: false, assignments: [], futureAssignments: [] } as never);
   vi.mocked(getLeadershipProjects).mockResolvedValue([]);
});
describe("home project membership", () => {
   it("shows a Team Lead on their project rather than on the bench without adding an allocation", async () => {
      vi.mocked(getLeadershipProjects).mockResolvedValue([{ id: 24, name: "Wifak", status: "ACTIVE", relations: ["TEAM_LEAD"], peopleCount: 4 }] as never);
      const home = await getEmployeeHome(user);
      expect(home.work).toMatchObject({ status: "AVAILABLE", data: { state: "SINGLE", projectCount: 1, assignments: [], leadershipProjects: [{ id: 24 }] } });
   });
   it("counts one project when the viewer is both a lead and an allocated resource", async () => {
      vi.mocked(resolveEffectiveResourceContext).mockResolvedValue({ requiresProject: true, assignments: [{ projectId: 24 }], futureAssignments: [] } as never);
      vi.mocked(getLeadershipProjects).mockResolvedValue([{ id: 24, status: "ACTIVE" }] as never);
      expect((await getEmployeeHome(user)).work).toMatchObject({ data: { projectCount: 1, state: "SINGLE" } });
   });
   it("does not keep someone off the bench solely for leading a finished project", async () => {
      vi.mocked(getLeadershipProjects).mockResolvedValue([{ id: 24, status: "COMPLETED" }] as never);
      expect((await getEmployeeHome(user)).work).toMatchObject({ data: { projectCount: 0, state: "BENCH" } });
   });
});
