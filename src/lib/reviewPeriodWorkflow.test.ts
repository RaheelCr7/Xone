import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { submitWeeklyScore } from "@/lib/scoring";
import { updateRequestStatus } from "@/lib/resourceRequests";
import { allocateCandidate } from "@/lib/resourceCandidates";
import { getApprovalChain } from "@/lib/hierarchy";
import { notify } from "@/lib/email";

vi.mock("@/lib/hierarchy", () => ({ getApprovalChain: vi.fn() }));
vi.mock("@/lib/performance/scoringOwnership", () => ({
   resolveScoringOwnership: vi.fn(async () => ({ status: "RESOLVED", ownership: { ownerId: 8, ownerName: "Scorer", ownerType: "TEAM_LEAD", resourceState: "SINGLE", ownershipDate: new Date("2026-09-20"), projectId: 3, projectName: "Apollo", projectCount: 1, teamLeadId: 8, developmentManagerId: null } })),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const periods = [
   { id: 1, type: "WEEKLY", label: "2026-W38", startDate: date("2026-09-14") },
   { id: 2, type: "MONTHLY", label: "September 2026", startDate: date("2026-09-01") },
   { id: 3, type: "QUARTERLY", label: "Q3 2026", startDate: date("2026-07-01") },
   { id: 4, type: "ANNUAL", label: "2026 annual", startDate: date("2026-01-01") },
   { id: 5, type: "MONTHLY", label: "September 2026", startDate: date("2027-09-01") },
   { id: 6, type: "WEEKLY", label: "2026-W38", startDate: date("2026-09-17") },
   { id: 7, type: "WEEKLY", label: "Alternate review", startDate: date("2026-09-18") },
] as const;

describe("review-period persistence and revision behavior", () => {
   const tx = {
      weeklyScore: {
         findUnique: vi.fn(async (input: { where: { targetUserId_reviewPeriodId: { reviewPeriodId: number } } }) => { void input; return null as unknown; }),
         findMany: vi.fn(async () => [] as unknown[]),
         create: vi.fn(async (input: unknown) => input),
         update: vi.fn(async (input: unknown) => input),
      },
      reviewPeriod: { count: vi.fn(async () => 1) },
      auditLog: { create: vi.fn(async () => ({ id: 1 })) },
   };
   beforeEach(() => {
      vi.clearAllMocks();
      tx.weeklyScore.findUnique.mockResolvedValue(null);
      tx.weeklyScore.findMany.mockResolvedValue([]);
      tx.reviewPeriod.count.mockResolvedValue(1);
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      vi.mocked(prisma.reviewPeriod.findUnique).mockImplementation((async ({ where }: { where: { id: number } }) => {
         const period = periods.find((p) => p.id === where.id);
         return period ? { ...period, status: "SCORING" } as never : null;
      }) as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, roleId: 7, role: { name: "Engineer" }, departmentId: 3, department: { name: "Engineering" }, reportsToId: 9, isActive: true, fullName: "Person" } as never);
      vi.mocked(prisma.kpiTemplate.findMany).mockResolvedValue([{ id: 11, version: 2, items: [{ id: 12, text: "Delivery", weight: 100, order: 1, type: "MANUAL" }] }] as never);
      vi.mocked(getApprovalChain).mockResolvedValue([{ id: 9, email: null }] as never);
   });

   const submit = (reviewPeriodId: number) => submitWeeklyScore({
      scorerId: 8, targetUserId: 2, reviewPeriodId,
      ratings: [{ kpiId: 12, kpiText: "Delivery", order: 1, rating: "MET", weight: 100 }],
      comment: "Current comment",
   });

   it.each(periods.slice(0, 4))("submits $type by period ID while storing only a true ISO week", async (period) => {
      await submit(period.id);
      expect(tx.weeklyScore.findUnique).toHaveBeenCalledWith(expect.objectContaining({
         where: { targetUserId_reviewPeriodId: { targetUserId: 2, reviewPeriodId: period.id } },
      }));
      const created = tx.weeklyScore.create.mock.calls.at(-1)?.[0] as { data: { isoWeek: string; reviewPeriodId: number } };
      expect(created.data.reviewPeriodId).toBe(period.id);
      expect(created.data.isoWeek).toMatch(/^\d{4}-W\d{2}$/);
      expect(created.data.isoWeek).not.toBe(period.label === "2026-W38" ? "not-a-week" : period.label);
      expect(notify).toHaveBeenCalledWith("SCORE_SUBMITTED", expect.objectContaining({ text: expect.stringContaining(period.label) }));
   });

   it("allows two periods with the same display label because IDs differ", async () => {
      await submit(2);
      await submit(5);
      const selectors = tx.weeklyScore.findUnique.mock.calls.map(([input]) => input.where.targetUserId_reviewPeriodId.reviewPeriodId);
      expect(selectors).toEqual([2, 5]);
      expect(tx.weeklyScore.create).toHaveBeenCalledTimes(2);
   });

   const legacy = (status: "PENDING" | "APPROVED" | "REJECTED") => ({
      id: 41, targetUserId: 2, reviewPeriodId: null, isoWeek: "2026-W38",
      revision: 1, revisionHistory: null, status, averagePercent: 40,
      comment: "Historical review", submittedAt: date("2026-09-15"), updatedAt: date("2026-09-16"),
      scorerId: 8, scoreItems: [{ kpiText: "Old KPI", evidence: [] }], approvalSteps: [],
   });

   it("adopts one legacy score only when its stored label identifies one weekly period", async () => {
      const old = legacy("REJECTED");
      tx.weeklyScore.findMany.mockResolvedValueOnce([old]);
      await submit(1);
      expect(tx.weeklyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
         where: { targetUserId: 2, reviewPeriodId: null, isoWeek: "2026-W38" }, take: 2,
      }));
      expect(tx.reviewPeriod.count).toHaveBeenCalledWith({ where: { type: "WEEKLY", label: "2026-W38" } });
      expect(tx.weeklyScore.update).toHaveBeenCalledWith(expect.objectContaining({
         where: { id: 41 }, data: expect.objectContaining({ reviewPeriodId: 1 }),
      }));
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
      expect(tx.weeklyScore.create).not.toHaveBeenCalled();
   });

   it.each(["PENDING", "APPROVED", "REJECTED"] as const)(
      "leaves an ambiguous %s legacy review untouched and creates a separate period review",
      async (status) => {
         const old = legacy(status);
         const before = structuredClone(old);
         tx.weeklyScore.findMany.mockResolvedValueOnce([old]);
         tx.reviewPeriod.count.mockResolvedValueOnce(2);
         await submit(6);
         expect(old).toEqual(before);
         expect(tx.weeklyScore.update).not.toHaveBeenCalled();
         expect(tx.weeklyScore.create).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ targetUserId: 2, reviewPeriodId: 6, isoWeek: "2026-W38" }),
         }));
      },
   );

   it("uses separate IDs for same-label, same-ISO-week periods", async () => {
      tx.weeklyScore.findMany.mockResolvedValue([legacy("REJECTED")]);
      tx.reviewPeriod.count.mockResolvedValue(2);
      await submit(1);
      await submit(6);
      expect(tx.weeklyScore.update).not.toHaveBeenCalled();
      expect(tx.weeklyScore.create.mock.calls.map(([input]) => (input as { data: { reviewPeriodId: number } }).data.reviewPeriodId)).toEqual([1, 6]);
   });

   it("does not adopt a legacy score merely because a different label projects to the same ISO week", async () => {
      tx.weeklyScore.findMany.mockResolvedValueOnce([]);
      await submit(7);
      expect(tx.weeklyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
         where: { targetUserId: 2, reviewPeriodId: null, isoWeek: "Alternate review" },
      }));
      expect(tx.weeklyScore.create).toHaveBeenCalledWith(expect.objectContaining({
         data: expect.objectContaining({ reviewPeriodId: 7, isoWeek: "2026-W38" }),
      }));
      expect(tx.weeklyScore.update).not.toHaveBeenCalled();
   });

   it("stores prior template, organization, scorer, evidence, and approval state before resubmission", async () => {
      tx.weeklyScore.findUnique.mockResolvedValueOnce({
         id: 41, revision: 2, revisionHistory: null, status: "REJECTED",
         averagePercent: 40, comment: "Prior comment", whatWentWell: "Prior good",
         improvementAreas: "Prior gap", nextPeriodFocus: "Prior focus", employeeComment: "Prior employee note",
         submittedAt: date("2026-09-15"), updatedAt: date("2026-09-16"),
         rejectionNote: "Revise", rejectedAt: date("2026-09-16"), rejectedById: 15,
         scorerId: 8, currentApproverId: null, reviewPeriodId: 2,
         templateId: 5, templateVersion: 1, staffRoleIdAtTime: 6, staffRoleNameAtTime: "Old role",
         departmentIdAtTime: 4, departmentNameAtTime: "Old department", managerIdAtTime: 20,
         scoreItems: [{ kpiText: "Old KPI", evidence: [{ label: "Old evidence" }] }],
         approvalSteps: [{ approverId: 15, status: "REJECTED" }],
      });
      await submit(2);
      const updated = tx.weeklyScore.update.mock.calls[0][0] as { data: { revisionHistory: string; templateId: number } };
      const prior = JSON.parse(updated.data.revisionHistory)[0];
      expect(prior).toMatchObject({
         templateId: 5, templateVersion: 1, staffRoleNameAtTime: "Old role",
         departmentNameAtTime: "Old department", managerIdAtTime: 20,
         scorerId: 8, rejectedById: 15, comment: "Prior comment",
         scoreItems: [{ evidence: [{ label: "Old evidence" }] }],
         approvalSteps: [{ status: "REJECTED" }],
      });
      expect(updated.data.templateId).toBe(11);
   });
});

describe("request and candidate transactional guards", () => {
   it.each(["UNDER_REVIEW", "REJECTED"] as const)("refuses a terminal request transition to %s", async (status) => {
      const tx = {
         resourceRequest: {
            updateMany: vi.fn(async () => ({ count: 0 })),
            findUniqueOrThrow: vi.fn(),
         },
         auditLog: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      await expect(updateRequestStatus(7, status, { reviewedByUserId: 9 })).rejects.toThrow("no longer in a reviewable state");
      expect(tx.resourceRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
         where: expect.objectContaining({ id: 7, status: { in: status === "UNDER_REVIEW" ? ["REQUESTED"] : ["REQUESTED", "UNDER_REVIEW"] } }),
      }));
      expect(tx.auditLog.create).not.toHaveBeenCalled();
   });

   it.each([false, true])("allocates candidates with automatic shares regardless of historical override=%s", async (confirmed) => {
      vi.mocked(prisma.resourceRequestCandidate.findUnique).mockResolvedValue({
         id: 3, resourceRequestId: 7, userId: 2, proposedAllocationPercentage: 50,
         proposedStartDate: date("2026-01-01"), proposedEndDate: date("2026-04-01"),
         resourceRequest: { id: 7, projectId: 4, projectTeamId: null, status: "REQUESTED", numberOfResources: 1 },
      } as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, isActive: true, isSuspended: false } as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE" } as never);
      const tx = {
         resourceRequestCandidate: { findUnique: vi.fn(async () => ({
            id: 3, resourceRequestId: 7, userId: 2, status: "PROPOSED",
            proposedAllocationPercentage: 50, proposedStartDate: date("2026-01-01"), proposedEndDate: date("2026-04-01"),
            overallocationConfirmed: confirmed, confirmedMaxAllocation: confirmed ? 200 : null,
            resourceRequest: { id: 7, projectId: 4, projectTeamId: null, status: "REQUESTED", numberOfResources: 1 },
         })), updateMany: vi.fn(async () => ({ count: 1 })) },
         resourceRequest: { update: vi.fn() }, auditLog: { create: vi.fn() },
         projectResourceAssignment: {
            count: vi.fn(async () => 0), findFirst: vi.fn(async () => null),
            findMany: vi.fn(async () => [{ id: 8, allocationPercentage: 100, startDate: date("2026-02-01"), plannedReleaseDate: date("2026-03-01"), actualReleaseDate: null, status: "PLANNED" }]),
            create: vi.fn(),
         },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      await expect(allocateCandidate(3, 7, 9)).resolves.toBeUndefined();
      expect(tx.projectResourceAssignment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ allocationPercentage: 100 }) }));
   });
});
