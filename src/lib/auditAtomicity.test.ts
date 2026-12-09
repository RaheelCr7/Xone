import { beforeEach, describe, expect, it, vi } from "vitest";
// Leadership capacity is integration-tested separately; these unit harnesses isolate their original command rules.
vi.mock("@/lib/project/leadershipAllocations", () => ({ syncLeadershipAllocations: vi.fn(async () => undefined) }));
import { prisma } from "@/lib/prisma";
import { createProject, updateProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { allocateCandidate } from "@/lib/resourceCandidates";
import { resetPasswordAction } from "@/app/admin/users/actions";
import { approveScoreAction, requestChangesAction } from "@/app/approvals/[scoreId]/actions";
import { notify } from "@/lib/email";

vi.mock("@/lib/auth", () => ({
  requireCapability: vi.fn(async () => ({ id: 9, isSuperAdmin: true })),
  requireUser: vi.fn(async () => ({ id: 9, fullName: "Approver" })),
  hashPassword: vi.fn(async () => "hashed-password"),
  isSuperAdmin: vi.fn(() => true),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("REDIRECT"); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

function transactionHarness(auditFails: boolean) {
  let committed = false;
  const tx = {
    auditLog: { create: vi.fn(async () => { if (auditFails) throw new Error("audit unavailable"); }) },
    user: { update: vi.fn(async () => ({ id: 2 })) },
    project: { create: vi.fn(async () => ({ id: 3 })), update: vi.fn(async () => ({ id: 3 })) },
    projectResourceAssignment: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null), count: vi.fn(async () => 0), create: vi.fn(async () => ({ id: 4 })) },
    resourceRequestCandidate: { findUnique: vi.fn(async () => ({ id: 5, resourceRequestId: 7, userId: 2, status: "PROPOSED", resourceRequest: { id: 7, projectId: 3, projectTeamId: null, requestedProjectRole: null, numberOfResources: 1, status: "REQUESTED" } })), updateMany: vi.fn(async () => ({ count: 1 })) },
    resourceRequest: { update: vi.fn(async () => ({ id: 7 })) },
    approvalStep: { updateMany: vi.fn(async () => ({ count: 1 })) },
    weeklyScore: { updateMany: vi.fn(async () => ({ count: 1 })) },
  };
  vi.mocked(prisma.$transaction).mockImplementation(async (operation) => {
    const result = await (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx);
    committed = true;
    return result as never;
  });
  return { tx, didCommit: () => committed };
}

describe("P3C authoritative transaction structure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, fullName: "Employee", email: null, isActive: true, isSuspended: false, roleId: 1 } as never);
    vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 3, status: "ACTIVE" } as never);
    vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.resourceRequestCandidate.findUnique).mockResolvedValue({ id: 5, resourceRequestId: 7, userId: 2, proposedAllocationPercentage: 50, proposedStartDate: new Date("2026-09-01"), proposedEndDate: null, resourceRequest: { id: 7, projectId: 3, projectTeamId: null, requestedProjectRole: null, numberOfResources: 1, status: "REQUESTED" } } as never);
    vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({ id: 6, status: "PENDING", currentApproverId: 9, revision: 1, targetUserId: 2, scorerId: 8, isoWeek: "2026-W38", averagePercent: 90 } as never);
    vi.mocked(prisma.approvalStep.findFirst).mockResolvedValueOnce({ id: 10, approverId: 9, status: "PENDING", stepOrder: 0 } as never).mockResolvedValueOnce(null);
  });

  const projectInput = { projectCode: "P3C", name: "Project", createdBy: 9 };
  const assignmentInput = { projectId: 3, userId: 2, allocationPercentage: 50, assignedByUserId: 9 };

  it.each([false, true])("project update commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const operation = updateProject(3, { name: "Revised" }, 9);
    if (fail) await expect(operation).rejects.toThrow("audit unavailable");
    else await expect(operation).resolves.toEqual({ id: 3 });
    expect(h.tx.project.update).toHaveBeenCalledOnce();
    expect(h.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "PROJECT_UPDATED" }) }));
    expect(h.didCommit()).toBe(!fail);
  });

  it.each([false, true])("project create commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const operation = createProject(projectInput);
    if (fail) await expect(operation).rejects.toThrow("audit unavailable");
    else await expect(operation).resolves.toEqual({ id: 3 });
    expect(h.tx.project.create).toHaveBeenCalledOnce();
    expect(h.didCommit()).toBe(!fail);
  });

  it.each([false, true])("resource assignment commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const operation = createAssignment(assignmentInput);
    if (fail) await expect(operation).rejects.toThrow("audit unavailable");
    else await expect(operation).resolves.toMatchObject({ assignment: { id: 4 } });
    expect(h.tx.projectResourceAssignment.create).toHaveBeenCalledOnce();
    expect(h.didCommit()).toBe(!fail);
    if (!fail) expect(notify).toHaveBeenCalledWith("RESOURCE_ASSIGNED", expect.objectContaining({ userId: 2, link: "/resources/my-projects", subject: expect.stringContaining("Assigned") }));
  });

  it.each([false, true])("candidate allocation commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const operation = allocateCandidate(5, 7, 9);
    if (fail) await expect(operation).rejects.toThrow("audit unavailable");
    else await expect(operation).resolves.toBeUndefined();
    expect(h.tx.resourceRequest.update).toHaveBeenCalledOnce();
    expect(h.didCommit()).toBe(!fail);
  });

  it.each([false, true])("password reset commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const form = new FormData();
    form.set("userId", "2"); form.set("password", "newpassword"); form.set("confirmPassword", "newpassword");
    const operation = resetPasswordAction(form);
    await expect(operation).rejects.toThrow(fail ? "audit unavailable" : "REDIRECT");
    expect(h.tx.user.update).toHaveBeenCalledOnce();
    expect(h.didCommit()).toBe(!fail);
    expect(vi.mocked(notify).mock.calls.length).toBe(fail ? 0 : 1);
  });

  it.each([false, true])("review approval commits only with its audit (failure=%s)", async (fail) => {
    const h = transactionHarness(fail);
    const form = new FormData(); form.set("scoreId", "6");
    const operation = approveScoreAction(form);
    await expect(operation).rejects.toThrow(fail ? "audit unavailable" : "REDIRECT");
    expect(h.tx.weeklyScore.updateMany).toHaveBeenCalledOnce();
    expect(h.didCommit()).toBe(!fail);
    expect(vi.mocked(notify).mock.calls.length).toBe(fail ? 0 : 1);
    if (!fail) expect(notify).toHaveBeenCalledWith("SCORE_APPROVED", expect.objectContaining({ userId: 2, link: "/me", subject: expect.stringContaining("approved") }));
  });

  it("routes a returned review to the scorer after its audit commits", async () => {
    const h = transactionHarness(false);
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: 8, email: null } as never);
    const form = new FormData(); form.set("scoreId", "6"); form.set("note", "Add evidence");
    await expect(requestChangesAction(form)).rejects.toThrow("REDIRECT");
    expect(h.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "SCORE_REJECTED" }) }));
    expect(notify).toHaveBeenCalledWith("SCORE_REJECTED", expect.objectContaining({ userId: 8, link: "/team", subject: expect.stringContaining("Changes requested") }));
  });

  it("routes the next approval step to its approver", async () => {
    transactionHarness(false);
    vi.mocked(prisma.approvalStep.findFirst).mockReset()
      .mockResolvedValueOnce({ id: 10, approverId: 9, status: "PENDING", stepOrder: 0 } as never)
      .mockResolvedValueOnce({ id: 11, approverId: 2, status: "PENDING", stepOrder: 1 } as never);
    const form = new FormData(); form.set("scoreId", "6");
    await expect(approveScoreAction(form)).rejects.toThrow("REDIRECT");
    expect(notify).toHaveBeenCalledWith("SCORE_SUBMITTED", expect.objectContaining({ userId: 2, link: "/approvals", subject: expect.stringContaining("pending your approval") }));
  });

  it.each(["2026-W38", "September 2026", "Q3 2026", "2026 annual"])(
    "uses period-aware approval and return notification text for %s",
    async (label) => {
      vi.mocked(prisma.weeklyScore.findUnique).mockResolvedValue({
        id: 6, status: "PENDING", currentApproverId: 9, revision: 1,
        targetUserId: 2, scorerId: 8, isoWeek: "2026-W38", averagePercent: 90,
        reviewPeriod: { label },
      } as never);
      transactionHarness(false);
      const approve = new FormData(); approve.set("scoreId", "6");
      await expect(approveScoreAction(approve)).rejects.toThrow("REDIRECT");
      expect(notify).toHaveBeenCalledWith("SCORE_APPROVED", expect.objectContaining({ subject: expect.stringContaining(label) }));

      vi.mocked(prisma.approvalStep.findFirst).mockReset().mockResolvedValueOnce({ id: 10, approverId: 9, status: "PENDING", stepOrder: 0 } as never);
      const returned = new FormData(); returned.set("scoreId", "6"); returned.set("note", "Revise");
      await expect(requestChangesAction(returned)).rejects.toThrow("REDIRECT");
      expect(notify).toHaveBeenCalledWith("SCORE_REJECTED", expect.objectContaining({ subject: expect.stringContaining(label) }));
    },
  );

  it("keeps a committed approval successful when notification delivery fails", async () => {
    const h = transactionHarness(false);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(notify).mockRejectedValueOnce(new Error("notification store down"));
    const form = new FormData(); form.set("scoreId", "6");
    await expect(approveScoreAction(form)).rejects.toThrow("REDIRECT");
    expect(h.didCommit()).toBe(true);
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });
});
