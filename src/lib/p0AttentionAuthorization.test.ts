import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authorization", () => ({
  getResourceScope: vi.fn(async () => [1]),
  getPerformanceScope: vi.fn(async () => [1]),
}));
vi.mock("@/lib/resource/public", () => ({
  getAuthorizedResourceContexts: vi.fn(async (_actor: unknown, ids: number[]) => new Map(ids.map((userId) => [userId, {
    userId, fullName: `User ${userId}`, roleName: null, departmentName: null,
    totalAllocation: 120, availableCapacity: 0, allocationStatus: "OVERALLOCATED",
    currentAssignments: [], upcomingReleases: [],
  }]))),
  getAuthorizedReleaseBenchRisks: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/performance/public", () => ({
  getAuthorizedPerformanceSummaries: vi.fn(async (_actor: unknown, ids: number[]) => new Map(ids.map((id) => [id, { warningStatus: "REVIEW_TRIGGERED" }]))),
}));
vi.mock("@/lib/resourceForecastServer", () => ({ getFullForecast: vi.fn() }));
vi.mock("@/lib/resourceRequests", () => ({ getDemandStats: vi.fn(async () => ({ criticalRequests: 9, unmetDemand: 9 })) }));

import { getAttentionCentre } from "@/lib/insights/attentionCentre";
import { getAuthorizedResourceContexts } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummaries } from "@/lib/performance/public";
import type { UserWithRole } from "@/lib/auth";

const employee = {
  id: 1,
  isSuperAdmin: false,
  isAdmin: false,
  role: null,
  adminRole: null,
} as unknown as UserWithRole;

describe("Attention Centre P0 behavior", () => {
  it("filters resource and performance items before counts and suppresses organization demand", async () => {
    const result = await getAttentionCentre(employee, [1, 2]);
    const allItems = [...result.critical, ...result.warnings, ...result.info];
    expect(allItems.some((item) => item.sourceModule === "RESOURCE" && item.subjectId === 1)).toBe(true);
    expect(allItems.some((item) => item.sourceModule === "PERFORMANCE" && item.subjectId === 1)).toBe(true);
    expect(allItems.every((item) => item.subjectId === 1 || item.subjectId === undefined)).toBe(true);
    expect(allItems.some((item) => item.subjectId === 2)).toBe(false);
    expect(allItems.some((item) => item.sourceModule === "DEMAND")).toBe(false);
    expect(result.total).toBe(allItems.length);
  });

  it("keeps Performance attention visible when Resource fails", async () => {
    vi.mocked(getAuthorizedResourceContexts).mockRejectedValueOnce(new Error("Resource down"));
    const result = await getAttentionCentre(employee, [1]);
    expect(result.status).toBe("PARTIAL");
    expect(result.availability.resource.status).toBe("UNAVAILABLE");
    expect(result.critical.some((item) => item.sourceModule === "PERFORMANCE")).toBe(true);
  });

  it("keeps Resource attention visible when Performance fails", async () => {
    vi.mocked(getAuthorizedPerformanceSummaries).mockRejectedValueOnce(new Error("Performance down"));
    const result = await getAttentionCentre(employee, [1]);
    expect(result.status).toBe("PARTIAL");
    expect(result.availability.performance.status).toBe("UNAVAILABLE");
    expect(result.warnings.some((item) => item.sourceModule === "RESOURCE")).toBe(true);
  });
});

it("does not fetch or count resource release alerts for ordinary resources", async () => {
  const { getAuthorizedReleaseBenchRisks } = await import("@/lib/resource/public");
  vi.mocked(getAuthorizedReleaseBenchRisks).mockClear();
  const result = await getAttentionCentre(employee, [1]);
  expect(getAuthorizedReleaseBenchRisks).not.toHaveBeenCalled();
  expect([...result.critical, ...result.warnings, ...result.info].some(item => item.id.startsWith("resource-release-bench-"))).toBe(false);
});

it.each(["canAssignResources", "canScheduleRelease", "canEditAssignment"])("keeps scoped release alerts for planners with %s", async permission => {
  const { getAuthorizedReleaseBenchRisks } = await import("@/lib/resource/public");
  vi.mocked(getAuthorizedReleaseBenchRisks).mockResolvedValueOnce(new Map([[1, {projectName:"Project", allocationPercentage:100, releaseDate:new Date(Date.now() + 5 * 86_400_000)} as never]]));
  const planner = {...employee, role:{[permission]:true}} as unknown as UserWithRole;
  const result = await getAttentionCentre(planner, [1]);
  expect(getAuthorizedReleaseBenchRisks).toHaveBeenLastCalledWith(planner, [1]);
  expect(result.info.some(item => item.id === "resource-release-bench-1")).toBe(true);
  expect(result.total).toBe([...result.critical, ...result.warnings, ...result.info].length);
});

it("does not call releases months away imminent attention items", async () => {
  const { getAuthorizedReleaseBenchRisks } = await import("@/lib/resource/public");
  const later = new Date(); later.setDate(later.getDate() + 90);
  vi.mocked(getAuthorizedReleaseBenchRisks).mockResolvedValueOnce(new Map([[1, {projectName:"Project", allocationPercentage:100, releaseDate:later} as never]]));
  const planner = {...employee, role:{canScheduleRelease:true}} as unknown as UserWithRole;
  const result = await getAttentionCentre(planner, [1]);
  expect(result.info.some(item => item.id === "resource-release-bench-1")).toBe(false);
});
