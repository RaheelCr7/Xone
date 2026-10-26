import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { submitWeeklyScore, ScoreSubmissionError } from "@/lib/scoring";
import { getApprovalChain } from "@/lib/hierarchy";
import { resolveScoringOwnership } from "@/lib/performance/scoringOwnership";
import { overrideScore, ScoreOverrideError } from "@/lib/performance/scoreOverride";
import { parseRevisionHistory, diffRatings } from "@/lib/performance/scoreRevisions";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/hierarchy", () => ({ getApprovalChain: vi.fn() }));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/performance/scoringOwnership", () => ({ resolveScoringOwnership: vi.fn() }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn(() => false),
}));

const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
const resolved = (over: object = {}) => ({
   status: "RESOLVED",
   ownership: { ownerId: 8, ownerName: "TL-A", ownerType: "TEAM_LEAD", resourceState: "SINGLE", ownershipDate: date("2026-03-08"), projectId: 1, projectName: "Artea", projectCount: 1, teamLeadId: 8, developmentManagerId: 30, ...over },
});

describe("F2 submission persists an immutable ownership snapshot", () => {
   type AnyArgs = { data: Record<string, unknown> };
   const tx = {
      weeklyScore: {
         findUnique: vi.fn<(args: unknown) => Promise<unknown>>(async () => null),
         findMany: vi.fn(async () => [] as unknown[]),
         create: vi.fn(async (a: AnyArgs) => a),
         update: vi.fn(async (a: AnyArgs) => a),
      },
      reviewPeriod: { count: vi.fn(async () => 1) },
      auditLog: { create: vi.fn(async () => ({ id: 1 })) },
   };
   beforeEach(() => {
      vi.clearAllMocks();
      tx.weeklyScore.findUnique.mockResolvedValue(null);
      vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (c: typeof tx) => Promise<unknown>)(tx) as never);
      vi.mocked(prisma.reviewPeriod.findUnique).mockResolvedValue({ id: 5, type: "WEEKLY", label: "2026-W10", status: "SCORING", startDate: date("2026-03-02"), endDate: date("2026-03-09") } as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, roleId: 7, role: { name: "Engineer" }, departmentId: 3, department: { name: "Eng" }, reportsToId: 9, isActive: true, fullName: "Person" } as never);
      vi.mocked(prisma.kpiTemplate.findMany).mockResolvedValue([{ id: 11, version: 2, items: [{ id: 12, text: "Delivery", weight: 100, order: 1, type: "MANUAL" }] }] as never);
      vi.mocked(getApprovalChain).mockResolvedValue([{ id: 9, email: null }] as never);
      vi.mocked(resolveScoringOwnership).mockResolvedValue(resolved() as never);
   });
   const submit = (scorerId: number) => submitWeeklyScore({ scorerId, targetUserId: 2, reviewPeriodId: 5, ratings: [{ kpiId: 12, kpiText: "Delivery", order: 1, rating: "MET", weight: 100 }], comment: null });

   it("stores who owned scoring, why, and the Resource context on first creation", async () => {
      await submit(8);
      expect(tx.weeklyScore.create.mock.calls[0][0].data).toMatchObject({
         scorerId: 8, scoringOwnerId: 8, scoringOwnerType: "TEAM_LEAD", scoringResourceState: "SINGLE",
         scoringProjectId: 1, scoringProjectName: "Artea", scoringProjectCount: 1, scoringTeamLeadId: 8, scoringDevelopmentManagerId: 30,
         scoringOwnershipDate: date("2026-03-08"),
      });
   });

   it("a shared resource is stored as HOD-owned", async () => {
      vi.mocked(resolveScoringOwnership).mockResolvedValue(resolved({ ownerId: 90, ownerType: "HOD", resourceState: "SHARED", projectId: null, projectName: null, projectCount: 2, teamLeadId: null }) as never);
      await submit(90);
      expect(tx.weeklyScore.create.mock.calls[0][0].data).toMatchObject({ scoringOwnerId: 90, scoringOwnerType: "HOD", scoringResourceState: "SHARED", scoringProjectCount: 2, scoringProjectId: null });
   });

   it("rejects a scorer who is not the resolved owner before writing anything", async () => {
      await expect(submit(55)).rejects.toThrow(ScoreSubmissionError);
      await expect(submit(55)).rejects.toThrow(/not the scoring owner/);
      expect(tx.weeklyScore.create).not.toHaveBeenCalled();
   });

   it("fails closed when ownership cannot be resolved", async () => {
      vi.mocked(resolveScoringOwnership).mockResolvedValue({ status: "UNRESOLVED", code: "HOD_NOT_CONFIGURED", message: "no HOD configured" } as never);
      await expect(submit(8)).rejects.toThrow("no HOD configured");
      expect(tx.weeklyScore.create).not.toHaveBeenCalled();
   });

   const rejected = { id: 40, status: "REJECTED", acknowledgedAt: null, revision: 1, revisionHistory: null, scorerId: 8, scoringOwnerId: 8, scoringOwnerType: "TEAM_LEAD", scoringOwnershipDate: date("2026-03-08"), scoreItems: [], approvalSteps: [], submittedAt: date("2026-03-03"), updatedAt: date("2026-03-04") };

   it("resubmitting a rejected review keeps the ORIGINAL owner even after a transfer, and preserves the revision", async () => {
      tx.weeklyScore.findUnique.mockResolvedValue(rejected);
      // The resource has since moved: today's resolution says TL-B (id 12) owns them.
      vi.mocked(resolveScoringOwnership).mockResolvedValue(resolved({ ownerId: 12, ownerName: "TL-B", teamLeadId: 12 }) as never);
      await submit(8);
      const update = tx.weeklyScore.update.mock.calls[0][0].data;
      for (const key of ["scoringOwnerId", "scoringOwnerType", "scoringResourceState", "scoringOwnershipDate", "scoringProjectId", "scoringTeamLeadId"]) expect(update).not.toHaveProperty(key);
      expect(update).toMatchObject({ scorerId: 8, revision: { increment: 1 } });
      const history = parseRevisionHistory(update.revisionHistory as string);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ revision: 1, status: "REJECTED", scorerId: 8, scoringOwnerType: "TEAM_LEAD" });
   });

   it("the new Team Lead cannot resubmit the old Team Lead's rejected review", async () => {
      tx.weeklyScore.findUnique.mockResolvedValue(rejected);
      vi.mocked(resolveScoringOwnership).mockResolvedValue(resolved({ ownerId: 12 }) as never);
      await expect(submit(12)).rejects.toThrow(/belongs to another scorer/);
      expect(tx.weeklyScore.update).not.toHaveBeenCalled();
   });

   it("a pre-F2 (legacy) review is still resubmitted by its original scorer, with no ownership rewrite", async () => {
      tx.weeklyScore.findUnique.mockResolvedValue({ ...rejected, scoringOwnerId: 8, scoringOwnerType: "LEGACY", scoringOwnershipDate: null });
      await submit(8);
      expect(tx.weeklyScore.update.mock.calls[0][0].data).not.toHaveProperty("scoringOwnerType");
   });
});

describe("F2 Management override", () => {
   const management = { id: 50, caps: ["canManagePerformance"] } as unknown as UserWithRole;
   const resourceManager = { id: 60, caps: ["canViewResources", "canAssignResources"] } as unknown as UserWithRole;
   const employee = { id: 70, caps: [] } as unknown as UserWithRole;
   const items = [
      { id: 101, templateItemId: 12, kpiText: "Delivery", weight: 50, rating: "PARTIAL", order: 1, evidence: [] },
      { id: 102, templateItemId: 13, kpiText: "Quality", weight: 50, rating: "MET", order: 2, evidence: [] },
   ];
   const approved = {
      id: 40, targetUserId: 2, reviewPeriodId: 5, status: "APPROVED", averagePercent: 75, comment: "ok", revision: 3, revisionHistory: null,
      scorerId: 8, scoringOwnerId: 8, scoringOwnerType: "TEAM_LEAD", scoringOwnershipDate: date("2026-03-08"),
      currentApproverId: null, acknowledgedAt: date("2026-03-10"), acknowledgedById: 2, updatedAt: date("2026-03-10"),
      scoreItems: items, approvalSteps: [{ id: 1, approverId: 9, stepOrder: 0, status: "APPROVED" }], reviewPeriod: { id: 5, label: "2026-W10" },
   };
   type Call = { where?: unknown; data: Record<string, unknown> };
   const tx = {
      weeklyScore: { findUnique: vi.fn<(args: unknown) => Promise<unknown>>(async () => approved), updateMany: vi.fn<(args: Call) => Promise<{ count: number }>>(async () => ({ count: 1 })) },
      scoreItem: { update: vi.fn<(args: Call) => Promise<object>>(async () => ({})) },
      auditLog: { create: vi.fn<(args: { data: { action: string; details: string; category: string; actorId: number; targetUserId: number } }) => Promise<{ id: number }>>(async () => ({ id: 1 })) },
   };
   beforeEach(() => {
      vi.clearAllMocks();
      tx.weeklyScore.findUnique.mockResolvedValue(approved);
      tx.weeklyScore.updateMany.mockResolvedValue({ count: 1 });
      vi.mocked(prisma.$transaction).mockImplementation(async (op) => (op as unknown as (c: typeof tx) => Promise<unknown>)(tx) as never);
   });
   const input = { weeklyScoreId: 40, ratings: [{ templateItemId: 12, rating: "MET" as const }], reason: "Calibration correction after review" };

   it("creates a revision, preserves the original scorer, and audits before/after with the reason", async () => {
      const result = await overrideScore(management, input);
      expect(result).toEqual({ revision: 4, averagePercent: 100 });

      const write = tx.weeklyScore.updateMany.mock.calls[0][0];
      expect(write.where).toEqual({ id: 40, revision: 3 });
      expect(write.data).toMatchObject({ averagePercent: 100, revision: { increment: 1 }, lastOverriddenById: 50, lastOverrideReason: "Calibration correction after review", acknowledgedAt: null });
      // Scorer, ownership snapshot, status and approval steps are untouched.
      for (const key of ["scorerId", "scoringOwnerId", "scoringOwnerType", "scoringOwnershipDate", "status", "currentApproverId", "approvalSteps"]) expect(write.data).not.toHaveProperty(key);

      const history = parseRevisionHistory(write.data.revisionHistory as string);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ kind: "MANAGEMENT_OVERRIDE", revision: 3, status: "APPROVED", averagePercent: 75, scorerId: 8, scoringOwnerType: "TEAM_LEAD", overriddenById: 50, overrideReason: "Calibration correction after review" });
      expect(history[0].after?.averagePercent).toBe(100);
      expect(diffRatings(history[0].ratings, history[0].after!.ratings)).toEqual([{ templateItemId: 12, kpiText: "Delivery", before: "PARTIAL", after: "MET" }]);

      expect(tx.scoreItem.update).toHaveBeenCalledTimes(1);
      expect(tx.scoreItem.update).toHaveBeenCalledWith({ where: { id: 101 }, data: { rating: "MET" } });

      const audit = tx.auditLog.create.mock.calls[0][0].data;
      expect(audit).toMatchObject({ action: "SCORE_MANAGEMENT_OVERRIDE", category: "ADMIN", actorId: 50, targetUserId: 2 });
      expect(JSON.parse(audit.details)).toMatchObject({
         weeklyScoreId: 40, reviewPeriod: "2026-W10", originalScorerId: 8, status: "APPROVED", reason: "Calibration correction after review",
         before: { averagePercent: 75 }, after: { averagePercent: 100 }, revision: 4,
      });
   });

   it("requires a real reason", async () => {
      for (const reason of ["", "   ", "short"]) await expect(overrideScore(management, { ...input, reason })).rejects.toThrow(/reason/i);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("denies actors without the Management performance capability", async () => {
      await expect(overrideScore(resourceManager, input)).rejects.toThrow(ScoreOverrideError);
      await expect(overrideScore(employee, input)).rejects.toThrow(/permission/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("rejects no-op edits, unknown KPIs and a concurrent change", async () => {
      await expect(overrideScore(management, { ...input, ratings: [{ templateItemId: 12, rating: "PARTIAL" }] })).rejects.toThrow(/Nothing was changed/);
      await expect(overrideScore(management, { ...input, ratings: [{ templateItemId: 999, rating: "MET" }] })).rejects.toThrow(/does not belong/);
      tx.weeklyScore.updateMany.mockResolvedValue({ count: 0 });
      await expect(overrideScore(management, input)).rejects.toThrow(/changed while you were editing/);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
   });

   it("keeps earlier revisions when overriding twice", async () => {
      await overrideScore(management, input);
      const first = tx.weeklyScore.updateMany.mock.calls[0][0].data.revisionHistory as string;
      tx.weeklyScore.findUnique.mockResolvedValue({ ...approved, revision: 4, revisionHistory: first, averagePercent: 100, scoreItems: [{ ...items[0], rating: "MET" }, items[1]] });
      await overrideScore(management, { ...input, ratings: [{ templateItemId: 13, rating: "NOT_MET" }], reason: "Second correction with a reason" });
      const history = parseRevisionHistory(tx.weeklyScore.updateMany.mock.calls[1][0].data.revisionHistory as string);
      expect(history.map((h) => h.revision)).toEqual([3, 4]);
   });
});
