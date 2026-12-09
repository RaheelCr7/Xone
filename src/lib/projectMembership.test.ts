import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectLeadershipRelations, projectMemberIds } from "@/lib/projectMembershipCore";
import { getLeadershipProjects } from "@/lib/projectMembership";
import { prisma } from "@/lib/prisma";

const now = new Date("2026-12-08T12:00:00Z");
const assignment = (userId: number, overrides = {}) => ({ userId, allocationPercentage: 50, startDate: new Date("2026-12-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", ...overrides });

beforeEach(() => vi.clearAllMocks());
describe("project membership across leadership and resources", () => {
   it("counts every named leadership role even without resource allocations", () => {
      expect([...projectMemberIds({ developmentManagerUserId: 1, projectManagerUserId: 2, deliveryManagerUserId: 3, hopUserId: 4, teams: [{ teamLeadUserId: 5 }], assignments: [] }, now)]).toEqual([2, 3, 1, 4, 5]);
   });
   it("counts a person once when they have multiple roles, teams and assignment rows", () => {
      expect(projectMemberIds({ developmentManagerUserId: 1, projectManagerUserId: 1, teams: [{ teamLeadUserId: 1 }, { teamLeadUserId: 1 }], assignments: [assignment(1), assignment(1), assignment(2)] }, now).size).toBe(2);
   });
   it("excludes inactive teams and future, ended or cancelled resource assignments", () => {
      expect([...projectMemberIds({ teams: [{ teamLeadUserId: 3, active: false }], assignments: [assignment(4, { startDate: new Date("2026-12-20") }), assignment(5, { status: "CANCELLED" }), assignment(6, { plannedReleaseDate: new Date("2026-12-08") }), assignment(7, { actualReleaseDate: new Date("2026-12-07") }), assignment(8)] }, now)]).toEqual([8]);
   });
   it.each([
      ["projectManagerUserId", "PROJECT_MANAGER"], ["deliveryManagerUserId", "DELIVERY_MANAGER"],
      ["developmentManagerUserId", "DEVELOPMENT_MANAGER"], ["hopUserId", "HEAD_OF_PROGRAM"],
   ])("recognizes %s as project membership", (field, relation) => {
      expect(projectLeadershipRelations({ [field]: 7 }, 7)).toEqual([relation]);
   });
   it("finds a team lead's project and includes all project people in the count", async () => {
      vi.mocked(prisma.project.findMany).mockResolvedValue([{ id: 24, name: "Wifak", projectCode: "WIFAK", status: "ACTIVE", developmentManagerUserId: 1, projectManagerUserId: 2, teams: [{ teamLeadUserId: 7 }], assignments: [assignment(8), assignment(7)] }] as never);
      const projects = await getLeadershipProjects(7, now);
      expect(projects[0]).toMatchObject({ id: 24, relations: ["TEAM_LEAD"], peopleCount: 4 });
      expect(prisma.project.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { OR: expect.arrayContaining([{ projectManagerUserId: 7 }, { deliveryManagerUserId: 7 }, { hopUserId: 7 }, { teams: { some: { active: true, teamLeadUserId: 7 } } }]) } }));
   });
});
