import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getResourceManageContext } from "@/lib/resource/resourceManage";

const date = (day: string) => new Date(`${day}T00:00:00Z`);
function assignment(id: number, start: string, overrides = {}) {
   return { id, projectId: id, teamLeadUserId: null, allocationPercentage: 100, projectRole: null,
      status: "PLANNED", startDate: date(start), plannedReleaseDate: date("2027-04-06"), actualReleaseDate: null,
      project: { name: `Project ${id}` }, teamLead: null, projectTeam: null, successorAssignments: [], ...overrides };
}

beforeEach(() => {
   vi.useFakeTimers();
   vi.setSystemTime(date("2026-12-07"));
   vi.mocked(prisma.project.findMany).mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe("resource management current and upcoming allocation", () => {
   it("shows a future booking separately from today's allocation", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([assignment(1, "2026-12-21")] as never);
      const context = await getResourceManageContext(2);
      expect(context.assignments).toEqual([]);
      expect(context.upcomingAssignments).toEqual([expect.objectContaining({ projectName: "Project 1", startDate: date("2026-12-21"), allocationPercentage: 100 })]);
   });
   it("counts started planned assignments and separates future active rows", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([assignment(1, "2026-12-07"), assignment(2, "2026-12-21", { status: "ACTIVE" })] as never);
      const context = await getResourceManageContext(2);
      expect(context.assignments.map((a) => a.id)).toEqual([1]);
      expect(context.assignments[0].status).toBe("ACTIVE");
      expect(context.upcomingAssignments?.map((a) => a.id)).toEqual([2]);
   });
   it("excludes ended and invalid bookings, and gives a valid booking its automatic share", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([
         assignment(1, "2026-12-01", { plannedReleaseDate: date("2026-12-07") }),
         assignment(2, "2026-12-01", { actualReleaseDate: date("2026-12-06") }),
         assignment(3, "2026-12-21", { allocationPercentage: 0 }),
         assignment(4, "2026-12-21", { actualReleaseDate: date("2026-12-20") }),
      ] as never);
      const context = await getResourceManageContext(2);
      expect(context.assignments).toEqual([]);
      expect(context.upcomingAssignments).toMatchObject([{ id: 3, allocationPercentage: 100 }]);
   });
});
