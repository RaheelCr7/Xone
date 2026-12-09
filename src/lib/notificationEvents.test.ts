import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { createRequest } from "@/lib/resourceRequests";
import { proposeCandidate } from "@/lib/resourceCandidates";
import { scheduleRelease, processDueReleases } from "@/lib/resourceReleases";
import { submitWeeklyScore } from "@/lib/scoring";
import { getApprovalChain } from "@/lib/hierarchy";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/resourceAllocation", () => ({ checkOverallocation: vi.fn(async () => ({ wouldBeTotal: 50, isOverallocated: false })) }));
vi.mock("@/lib/resourceAssignments", () => ({
   assertAllocationCapacity: vi.fn(),
   ResourceCommandError: class ResourceCommandError extends Error {},
   validateAssignmentCommand: vi.fn(async () => undefined),
   getIntervalCapacityForUser: vi.fn(async () => ({ maximumResultingAllocation: 50, isOverallocated: false, conflictBoundaries: [], conflictingAssignmentIds: [] })),
}));
vi.mock("@/lib/hierarchy", () => ({ getApprovalChain: vi.fn() }));
vi.mock("@/lib/performance/scoringOwnership", () => ({
   resolveScoringOwnership: vi.fn(async () => ({ status: "RESOLVED", ownership: { ownerId: 8, ownerName: "Scorer", ownerType: "TEAM_LEAD", resourceState: "SINGLE", ownershipDate: new Date("2026-09-20"), projectId: 3, projectName: "Apollo", projectCount: 1, teamLeadId: 8, developmentManagerId: null } })),
}));

const dueDate = new Date("2026-09-01T00:00:00.000Z");

describe("P3C lifecycle notification payloads", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, isActive: true, isSuspended: false } as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 3, status: "ACTIVE" } as never);
      vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 9, email: null }] as never);
      vi.mocked(prisma.resourceRequest.findUnique).mockResolvedValue({ id: 7, status: "REQUESTED", numberOfResources: 1, _count: { assignments: 0 } } as never);
      vi.mocked(prisma.resourceRequestCandidate.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ id: 4, projectId: 3, projectTeamId: null, userId: 2, allocationPercentage: 50, startDate: new Date("2026-08-01"), status: "ACTIVE", actualReleaseDate: null } as never);
      const tx = {
         $queryRaw: vi.fn(async () => [{ status: "REQUESTED", numberOfResources: 1 }]),
         user: { findUnique: vi.fn(async () => ({ roleId: 1, isActive: true, isSuspended: false })) },
         auditLog: { create: vi.fn(async () => ({ id: 1 })) },
         resourceRequest: { create: vi.fn(async () => ({ id: 7, project: { name: "Apollo" }, requestedBy: { fullName: "Lead" } })) },
         resourceRequestCandidate: { create: vi.fn(async () => ({ id: 8, userId: 2, user: { id: 2, email: null, fullName: "Employee" } })) },
         projectResourceAssignment: {
            count: vi.fn(async () => 0),
            update: vi.fn(async () => ({ id: 4, userId: 2, user: { email: null }, project: { name: "Apollo" } })),
            updateMany: vi.fn(async () => ({ count: 1 })),
            findUniqueOrThrow: vi.fn(async () => ({ id: 4, userId: 2, user: { email: null }, project: { name: "Apollo" } })),
         },
         weeklyScore: { findUnique: vi.fn(async () => null), create: vi.fn(async () => ({ id: 12 })) },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
   });

   it("routes a new request to a resource manager without requiring email", async () => {
      await createRequest({ projectId: 3, requestedByUserId: 2, numberOfResources: 1, allocationPercentage: 50, requiredFromDate: new Date("2026-10-01"), requiredUntilDate: new Date("2026-11-01"), priority: "HIGH" });
      expect(notify).toHaveBeenCalledWith("RESOURCE_REQUEST_CREATED", expect.objectContaining({ userId: 9, to: null, link: "/admin/resource-demand", subject: expect.stringContaining("Apollo") }));
   });

   it("routes a submitted review to its current approver", async () => {
      vi.mocked(prisma.reviewPeriod.findUnique).mockResolvedValue({ id: 6, status: "SCORING", startDate: new Date("2026-09-01"), label: "September review" } as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 2, roleId: 1, role: { name: "Engineer" }, department: null, departmentId: null, reportsToId: 9, isActive: true } as never)
         .mockResolvedValueOnce({ fullName: "Employee" } as never);
      vi.mocked(prisma.kpiTemplate.findMany).mockResolvedValue([{ id: 11, version: 1, items: [{ id: 12, text: "Delivery", weight: 100, order: 1, type: "MANUAL" }] }] as never);
      vi.mocked(getApprovalChain).mockResolvedValue([{ id: 9, email: null }] as never);
      await submitWeeklyScore({ scorerId: 8, targetUserId: 2, reviewPeriodId: 6, ratings: [{ kpiId: 12, kpiText: "Delivery", order: 1, rating: "MET", weight: 100 }], comment: null });
      expect(notify).toHaveBeenCalledWith("SCORE_SUBMITTED", expect.objectContaining({ userId: 9, to: null, link: "/approvals", subject: expect.stringContaining("Employee") }));
   });

   it("routes a candidate proposal to the proposed resource", async () => {
      await proposeCandidate({ resourceRequestId: 7, userId: 2, proposedAllocationPercentage: 50, proposedStartDate: new Date("2026-10-01"), proposedEndDate: null, proposedByUserId: 9 });
      expect(notify).toHaveBeenCalledWith("RESOURCE_CANDIDATE_PROPOSED", expect.objectContaining({ userId: 2, to: null, link: "/resources/my-projects", subject: expect.stringContaining("proposed") }));
   });

   it("routes a scheduled release to the assigned resource", async () => {
      await scheduleRelease(4, { plannedReleaseDate: new Date("2026-10-01"), scheduledByUserId: 9 });
      expect(notify).toHaveBeenCalledWith("RESOURCE_RELEASE_SCHEDULED", expect.objectContaining({ userId: 2, to: null, link: "/resources/my-projects", subject: expect.stringContaining("Apollo") }));
   });

   it("sends a completed release only after an audited commit with a stable identity", async () => {
      vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([{ id: 4, userId: 2, plannedReleaseDate: dueDate, user: { email: null }, project: { name: "Apollo" } }] as never);
      expect(await processDueReleases()).toBe(1);
      expect(notify).toHaveBeenCalledWith("RESOURCE_RELEASED", expect.objectContaining({ userId: 2, to: null, link: "/resources/2", subject: expect.stringContaining("Apollo"), idempotencyKey: "resource-release:4" }));
   });
});
