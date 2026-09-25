import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  assertReviewPeriodTransition,
  canTransitionReviewPeriod,
  resolveKpiTemplate,
  validateKpiTemplateItems,
  ReviewWorkflowError,
  appendRevisionHistory,
} from "@/lib/scoring";
import { ResourceCommandError, validateAssignmentCommand } from "@/lib/resourceAssignments";
import { allocateCandidate } from "@/lib/resourceCandidates";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { calculateCapacityMetrics } from "@/lib/resourceForecast";

describe("P1 performance integrity", () => {
  it("enforces the review period state machine", () => {
    expect(canTransitionReviewPeriod("UPCOMING", "OPEN")).toBe(true);
    expect(canTransitionReviewPeriod("APPROVAL", "CLOSED")).toBe(true);
    expect(canTransitionReviewPeriod("CLOSED", "OPEN")).toBe(false);
    expect(() => assertReviewPeriodTransition("APPROVAL", "SCORING")).toThrow(ReviewWorkflowError);
  });

  it("rejects invalid and accepts balanced KPI templates", () => {
    expect(() => validateKpiTemplateItems([{ text: "Quality", weight: 60, order: 0 }, { text: "Delivery", weight: 40, order: 1 }])).not.toThrow();
    expect(() => validateKpiTemplateItems([{ text: "Quality", weight: 0, order: 0 }])).toThrow("total 100");
    expect(() => validateKpiTemplateItems([{ text: "", weight: 100, order: 0 }])).toThrow("text");
  });

  it("fails template resolution when no active version or overlapping versions exist", async () => {
    vi.mocked(prisma.kpiTemplate.findMany).mockResolvedValueOnce([] as never);
    await expect(resolveKpiTemplate({ roleId: 1, reviewPeriodDate: new Date("2026-01-01") })).rejects.toThrow("No active KPI template");

    vi.mocked(prisma.kpiTemplate.findMany).mockResolvedValueOnce([
      { id: 1, version: 1, items: [{ text: "A", weight: 100, order: 0 }] },
      { id: 2, version: 2, items: [{ text: "B", weight: 100, order: 0 }] },
    ] as never);
    await expect(resolveKpiTemplate({ roleId: 1, reviewPeriodDate: new Date("2026-01-01") })).rejects.toThrow("overlap");
  });

  it("preserves rejected-review evidence and approval history before resubmission", () => {
    const history = appendRevisionHistory(null, { revision: 1, scoreItems: [{ kpiText: "Quality", rating: "PARTIAL" }], approvalSteps: [{ status: "REJECTED" }] });
    const next = appendRevisionHistory(history, { revision: 2, scoreItems: [{ kpiText: "Quality", rating: "MET" }], approvalSteps: [{ status: "PENDING" }] });
    expect(JSON.parse(next)).toHaveLength(2);
    expect(JSON.parse(next)[0].approvalSteps[0].status).toBe("REJECTED");
  });
});

describe("P1 resource command validation", () => {
  beforeEach(() => {
    vi.mocked(prisma.user.findUnique).mockReset();
    vi.mocked(prisma.project.findUnique).mockReset();
    vi.mocked(prisma.projectTeam.findUnique).mockReset();
  });

  it("rejects negative, zero, fractional, and over-100 allocation", async () => {
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: -10 })).rejects.toThrow(ResourceCommandError);
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 0 })).rejects.toThrow("between 1 and 100");
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 20.5 })).rejects.toThrow("between 1 and 100");
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 101 })).rejects.toThrow("between 1 and 100");
  });

  it("rejects invalid dates and lifecycle contradictions", async () => {
    const start = new Date("2026-01-10");
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 50, startDate: start, plannedReleaseDate: start, status: "RELEASE_SCHEDULED" })).rejects.toThrow("after");
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 50, startDate: start, status: "RELEASED" })).rejects.toThrow("actual release");
  });

  it("rejects inactive resources and project/team mismatches", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 1, isActive: false, isSuspended: false } as never);
    vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 1, status: "ACTIVE" } as never);
    await expect(validateAssignmentCommand({ projectId: 1, userId: 1, allocationPercentage: 50 })).rejects.toThrow("Inactive");

    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 1, isActive: true, isSuspended: false } as never);
    vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 5, projectId: 99, active: true } as never);
    await expect(validateAssignmentCommand({ projectId: 1, projectTeamId: 5, userId: 1, allocationPercentage: 50 })).rejects.toThrow("does not belong");
  });

  it("accepts an active assignment with a matching active project team", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 1, isActive: true, isSuspended: false } as never);
    vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 1, status: "ACTIVE" } as never);
    vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 5, projectId: 1, active: true } as never);
    await expect(validateAssignmentCommand({ projectId: 1, projectTeamId: 5, userId: 1, allocationPercentage: 50 })).resolves.toBeUndefined();
  });
});

describe("P1 resource historical and candidate behavior", () => {
  it("keeps a released assignment effective before its actual release date", () => {
    const assignment = {
      allocationPercentage: 100,
      startDate: new Date("2026-01-01"),
      plannedReleaseDate: null,
      actualReleaseDate: new Date("2026-04-01"),
      status: "RELEASED",
    };
    expect(isAssignmentEffective(assignment, new Date("2026-02-01"))).toBe(true);
    expect(isAssignmentEffective(assignment, new Date("2026-04-01"))).toBe(false);
  });

  it("uses the same effective-date rule in forecast capacity", () => {
    const metrics = calculateCapacityMetrics([{
      userId: 1, fullName: "A", roleId: 1, roleName: "Engineer", departmentId: 1, departmentName: "Engineering",
      assignments: [{ allocationPercentage: 100, startDate: new Date("2026-01-01"), plannedReleaseDate: null, actualReleaseDate: new Date("2026-04-01"), status: "RELEASED", projectId: 1, projectName: "P" }],
    }], new Date("2026-02-01"));
    expect(metrics.totalAllocatedCapacity).toBe(100);
  });

  it("rejects a candidate allocation when the caller request id does not match", async () => {
    vi.mocked(prisma.resourceRequestCandidate.findUnique).mockResolvedValue({ id: 7, resourceRequestId: 10, userId: 2, resourceRequest: { projectId: 3, projectTeamId: null, requestedProjectRole: null, numberOfResources: 1, status: "REQUESTED" } } as never);
    await expect(allocateCandidate(7, 11, 99)).rejects.toThrow("does not belong");
  });
});
