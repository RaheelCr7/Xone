import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { executeAITool, getToolDefinitions } from "@/lib/ai/toolRegistry";
import { getPerformanceScope, getResourceScope } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { createSessionToken, verifySessionToken } from "@/lib/session";

function user(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    fullName: "Employee",
    username: "employee",
    passwordHash: "hash",
    isAdmin: false,
    isSuperAdmin: false,
    isActive: true,
    isSuspended: false,
    email: null,
    phoneNumber: null,
    profileImage: null,
    profileImageMimeType: null,
    roleId: 10,
    departmentId: 20,
    adminRoleId: 30,
    reportsToId: null,
    role: null,
    adminRole: null,
    ...overrides,
  } as unknown as Parameters<typeof hasCapability>[0];
}

describe("P0 authorization behavior", () => {
  beforeEach(() => {
    vi.mocked(prisma.user.findMany).mockReset();
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.resourceRequest.findUnique).mockReset();
  });

  it("does not infer Super Admin from isAdmin and a missing staff role", () => {
    expect(isSuperAdmin(user({ isAdmin: true, roleId: null, isSuperAdmin: false }))).toBe(false);
    expect(isSuperAdmin(user({ isAdmin: true, roleId: null, isSuperAdmin: true }))).toBe(true);
  });

  it("keeps Resource and Performance capabilities independent", () => {
    const resourceOnly = user({ adminRole: { canViewResources: true, canViewPerformanceSummary: false } });
    expect(hasCapability(resourceOnly, "canViewResources")).toBe(true);
    expect(hasCapability(resourceOnly, "canViewPerformanceSummary")).toBe(false);
  });

  it("rejects AI use before any tool handler can disclose data", async () => {
    const result = await executeAITool("getPerson360", { userId: 999 }, { user: user({ adminRole: { canViewResources: true, canUseAIResourceQuery: true, canUseAI: false } }) });
    expect(result.error).toContain("permission to use XOne AI");
  });

  it("requires every declared AI capability", async () => {
    const result = await executeAITool("getPerson360", { userId: 999 }, { user: user({ adminRole: { canViewResources: true, canUseAIResourceQuery: false, canUseAI: true } }) });
    expect(result.error).toContain("permission to access this data");
  });

  it("exposes only the caller's AI capability set to the provider", () => {
    const actor = user({ adminRole: { canUseAI: true, canViewResources: true, canUseAIResourceQuery: true } });
    const names = getToolDefinitions(actor).map((tool) => tool.name);
    expect(names).toContain("searchResources");
    expect(names).not.toContain("getManagement360");
    expect(names).not.toContain("getProjectDetails");
  });

  it("keeps Resource and Performance scopes separate for a Resource-only manager", async () => {
    const actor = user({ id: 10, adminRole: { canViewResources: true, canViewAllResources: true } });
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 1 }, { id: 2 }] as never);
    await expect(getResourceScope(actor)).resolves.toEqual([1, 2]);
    await expect(getPerformanceScope(actor)).resolves.toEqual([10]);
  });

  it("denies arbitrary person access even when the AI caller has Resource permission", async () => {
    const actor = user({ id: 10, adminRole: { canUseAI: true, canViewResources: true, canUseAIResourceQuery: true, canUseAIPerformanceQuery: true } });
    const result = await executeAITool("getPerson360", { userId: 999 }, { user: actor });
    expect(result.error).toContain("permission to access this resource");
  });

  it("denies AI candidate lookup when the request is outside ownership scope", async () => {
    const actor = user({ id: 10, adminRole: { canUseAI: true, canViewResources: true, canProposeCandidates: true, canUseAIResourceQuery: true } });
    vi.mocked(prisma.resourceRequest.findUnique).mockResolvedValue({ requestedByUserId: 99, projectTeam: { teamLeadUserId: 88 } } as never);
    const result = await executeAITool("getCandidatesForRequest", { resourceRequestId: 50 }, { user: actor });
    expect(result.result).toEqual({ error: "You do not have permission to access this request." });
  });

  it("binds sessions to the current session version", async () => {
    process.env.SESSION_SECRET = "p0-verification-test-secret";
    const token = await createSessionToken(10, 3);
    await expect(verifySessionToken(token)).resolves.toMatchObject({ userId: 10, sessionVersion: 3 });
    await expect(verifySessionToken(token.replace(/./, "x"))).resolves.toBeNull();
  });
});
