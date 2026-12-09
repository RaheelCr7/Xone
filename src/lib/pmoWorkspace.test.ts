// These harnesses isolate leave/access rules; automatic shares have database coverage.
vi.mock("@/lib/resource/automaticAllocationServer", () => ({ withAutomaticRelations: async (value: unknown) => value }));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { getResourceTimeOffContext } from "@/lib/resource/resourceTimeOff";
import { getPmoWorkspace } from "@/lib/resource/pmoWorkspace";

vi.mock("@/lib/auth", () => ({ hasCapability: (actor: { caps: string[] }, capability: string) => actor.caps.includes(capability) }));
vi.mock("@/lib/authorization", () => ({ getResourceScope: vi.fn(async () => [10]) }));
vi.mock("@/lib/projectScope", () => ({ getAccessibleProjectIds: vi.fn(async () => [1]) }));
vi.mock("@/lib/resource/resourceTimeOff", () => ({ getResourceTimeOffContext: vi.fn() }));
vi.mock("@/lib/leave/leaveBalances", () => ({ loadHolidaySet: vi.fn(async () => new Set()), workingWeekdays: () => [1, 2, 3, 4, 5] }));
const actor = { id: 5, caps: ["canViewResources"] } as unknown as UserWithRole;
const period = { from: "2026-12-07", to: "2026-12-11", span: 5 };

beforeEach(() => {
   vi.mocked(getResourceTimeOffContext).mockResolvedValue({ spans: [], authorizedUserIds: [10] });
   const assignment = { id: 1, projectId: 1, allocationPercentage: 50, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: null, status: "ACTIVE", project: { name: "Allowed project" }, teamLead: null };
   vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 10, fullName: "Visible person", jobTitle: "Engineer", department: { name: "Development", unitId: 1, unit: { name: "Project Delivery" } }, skills: [], projectAssignments: [assignment, { ...assignment, id: 2, projectId: 2, allocationPercentage: 60, project: { name: "RESTRICTED PROJECT NAME" } }] }] as never);
   vi.mocked(prisma.project.findMany).mockResolvedValue([{ id: 1, name: "Allowed project", projectCode: "P1", status: "ACTIVE", unitId: 1, unit: { name: "Project Delivery" }, developmentManager: { fullName: "Manager" }, teams: [{ teamLeadUserId: 5 }], requests: [], milestones: [], risks: [] }] as never);
});

describe("PMO workspace scoping", () => {
   it("enforces resource and project scopes while retaining total daily workload for conflict detection", async () => {
      const data = await getPmoWorkspace(actor, period);
      expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [10] }, isActive: true, isSuperAdmin: false, isSuspended: false } }));
      expect(prisma.project.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [1] } } }));
      expect(data.people[0].assignments.map((a) => a.projectId)).toEqual([1]);
      expect(data.people[0].days[0].allocation).toBe(110);
      expect(JSON.stringify(data)).not.toContain("RESTRICTED PROJECT NAME");
      expect(data.projects[0].unmetDemand).toBeNull();
   });
   it("leaves effective contribution unknown when leave is outside the actor's access", async () => {
      vi.mocked(getResourceTimeOffContext).mockResolvedValue({ spans: [], authorizedUserIds: [] });
      const data = await getPmoWorkspace(actor, period);
      expect(data.people[0].days.every((day) => day.available === null)).toBe(true);
      expect(data.people[0].assignments[0].contribution).toBeNull();
   });
   it("fails before reading data for viewers without resource access", async () => {
      const users = vi.mocked(prisma.user.findMany); users.mockClear();
      await expect(getPmoWorkspace({ id: 6, caps: [] } as unknown as UserWithRole, period)).rejects.toThrow("Resource access");
      expect(users).not.toHaveBeenCalled();
   });
});
