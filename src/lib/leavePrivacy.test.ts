import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
   getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));

import { getLeaveCalendar, getMyLeave, getApprovalQueue, getLeaveRequestForViewer } from "@/lib/leave/leaveQueries";
import { getAuthorizedAvailability, listAuthorizedLeaveInRange, getMyUpcomingLeave } from "@/lib/leave/public";
import { addLeaveApprovalAttentionItems, type AttentionItem } from "@/lib/insights/attentionCentre";
import { executeAITool, getToolDefinitions, AI_TOOLS } from "@/lib/ai/toolRegistry";
import { addCalendarDays, localCalendarDay } from "@/lib/leave/leaveRules";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";
import { getLeaveScope } from "@/lib/leave/visibility";

const as = (id: number, extra: object = {}) => ({ id, role: { isTopOfHierarchy: false }, ...extra }) as unknown as UserWithRole;
const today = localCalendarDay();
const raw = (over: Record<string, unknown> = {}) => ({
   id: 1, userId: 10, leaveTypeId: 1, startDate: today, endDate: today, startPortion: "FULL_DAY", endPortion: "FULL_DAY",
   reason: "PRIVATE-MEDICAL-REASON", status: "APPROVED", approverId: 20, decisionComment: "PRIVATE-COMMENT", decidedAt: null, submittedAt: today,
   leaveType: { name: "Sick" }, user: { fullName: "Emp" }, approver: { fullName: "Mgr" }, ...over,
});
const mocks = prisma as unknown as { leaveRequest: Record<string, ReturnType<typeof vi.fn>>; projectResourceAssignment: Record<string, ReturnType<typeof vi.fn>>; user: Record<string, ReturnType<typeof vi.fn>> };

beforeEach(() => {
   vi.clearAllMocks();
   mocks.leaveRequest.findMany.mockResolvedValue([]);
   mocks.projectResourceAssignment.findMany.mockResolvedValue([]);
   mocks.user.findMany.mockResolvedValue([]);
});

describe("F3 privacy: the reason is only visible to the requester and the approver", () => {
   it.each(["projectManagerUserId", "deliveryManagerUserId", "hopUserId"])("%s can plan project leave dates without reading private reasons", async field => {
      mocks.projectResourceAssignment.findMany.mockResolvedValue([{ userId: 10, status: "ACTIVE", allocationPercentage: 100, startDate: addCalendarDays(today, -5), plannedReleaseDate: null, actualReleaseDate: null, teamLeadUserId: null, projectTeam: null, project: { developmentManagerUserId: null, [field]: 40 } }]);
      expect((await getLeaveScope(as(40))).relations.get(10)).toBe("PROJECT_LEADER");
      expect((await getLeaveScope(as(41))).relations.has(10)).toBe(false);
      mocks.leaveRequest.findUnique.mockResolvedValue(raw());
      const row = await getLeaveRequestForViewer(as(40), 1);
      expect(row?.reason).toBeNull();
      expect(row?.decisionComment).toBeNull();
   });
   it("My Leave shows the requester their own reason", async () => {
      mocks.leaveRequest.findMany.mockResolvedValue([raw()]);
      mocks.user.findMany.mockResolvedValue([{ id: 10, isActive: true }]);
      const { requests } = await getMyLeave(as(10));
      expect(requests[0].reason).toBe("PRIVATE-MEDICAL-REASON");
      expect(requests[0].decisionComment).toBe("PRIVATE-COMMENT");
   });

   it("the approval queue shows the approver the reason", async () => {
      mocks.leaveRequest.findMany.mockResolvedValue([raw({ status: "PENDING" })]);
      const queue = await getApprovalQueue(as(20));
      expect(queue.pending[0].reason).toBe("PRIVATE-MEDICAL-REASON");
   });

   it("an organization-wide viewer, a Team Lead and a Development Manager never receive the reason or decision comment", async () => {
      for (const viewer of [as(30, { caps: ["canViewAllLeave"] }), as(31, { superAdmin: true }), as(32)]) {
         mocks.leaveRequest.findMany.mockResolvedValue([raw()]);
         mocks.projectResourceAssignment.findMany.mockResolvedValue([{ userId: 10, status: "ACTIVE", allocationPercentage: 100, startDate: addCalendarDays(today, -5), plannedReleaseDate: null, actualReleaseDate: null, teamLeadUserId: 32, projectTeam: null, project: { developmentManagerUserId: null } }]);
         const calendar = await getLeaveCalendar(viewer, {});
         expect(calendar.rows).toHaveLength(1);
         expect(JSON.stringify(calendar.rows)).not.toContain("PRIVATE");
         expect(calendar.rows[0].reason).toBeNull();
      }
   });

   it("a single-request lookup by an unrelated viewer returns nothing; a related viewer gets it without the reason", async () => {
      mocks.leaveRequest.findUnique.mockResolvedValue(raw());
      expect(await getLeaveRequestForViewer(as(99), 1)).toBeNull();
      const seen = await getLeaveRequestForViewer(as(30, { caps: ["canViewAllLeave"] }), 1);
      expect(seen?.reason).toBeNull();
   });

   it("others only see approved and pending leave, never rejected or cancelled", async () => {
      mocks.leaveRequest.findMany.mockResolvedValue([raw({ id: 1, status: "APPROVED" }), raw({ id: 2, status: "REJECTED" }), raw({ id: 3, status: "CANCELLED" }), raw({ id: 4, status: "PENDING" })]);
      const calendar = await getLeaveCalendar(as(30, { caps: ["canViewAllLeave"] }), {});
      expect(calendar.rows.map((row) => row.id).sort()).toEqual([1, 4]);
   });

   it("AI results carry neither the reason nor the leave type", async () => {
      mocks.projectResourceAssignment.findMany.mockResolvedValue([]);
      mocks.leaveRequest.findMany.mockResolvedValue([{ id: 1, userId: 10, startDate: today, endDate: today, startPortion: "FULL_DAY", endPortion: "FULL_DAY", reason: "PRIVATE-MEDICAL-REASON", leaveType: { name: "Sick" } }]);
      mocks.user.findMany.mockResolvedValue([{ id: 10, fullName: "Emp", isActive: true }]);
      const spans = await listAuthorizedLeaveInRange(as(30, { caps: ["canViewAllLeave"] }), {});
      expect(spans).toHaveLength(1);
      const text = JSON.stringify(spans);
      expect(text).not.toMatch(/PRIVATE|Sick|reason/);
   });

   it("notification and audit event copy contains no reason placeholder", () => {
      for (const event of NOTIFICATION_EVENTS.filter((e) => e.key.startsWith("LEAVE_"))) expect(`${event.label} ${event.description}`.toLowerCase()).not.toContain("reason");
      expect(NOTIFICATION_EVENTS.filter((e) => e.key.startsWith("LEAVE_")).map((e) => e.key)).toEqual(["LEAVE_REQUESTED", "LEAVE_DECIDED", "LEAVE_CANCELLED"]);
   });
});

describe("F3 authorization for availability reads", () => {
   it("an unrelated employee cannot see a colleague's availability; the person can see their own", async () => {
      expect(await getAuthorizedAvailability(as(99), 10, undefined)).toBeNull();
      mocks.user.findMany.mockResolvedValue([{ id: 99, fullName: "Me", isActive: true }]);
      mocks.leaveRequest.findMany.mockResolvedValue([]);
      const self = await getAuthorizedAvailability(as(99), 99, undefined);
      expect(self).toMatchObject({ userId: 99, status: "AVAILABLE" });
   });

   it("an unrelated employee's range query returns only their own leave scope", async () => {
      mocks.leaveRequest.findMany.mockResolvedValue([]);
      await listAuthorizedLeaveInRange(as(99), {});
      const where = mocks.leaveRequest.findMany.mock.calls[0][0].where;
      expect(where.userId.in).toEqual([99]);
   });

   it("my upcoming leave is scoped to the actor", async () => {
      await getMyUpcomingLeave(as(99));
      expect(mocks.leaveRequest.findMany.mock.calls[0][0].where.userId).toBe(99);
   });
});

describe("F3 AI tools", () => {
   it("registers four read-only self-authorizing leave tools that need only canUseAI", () => {
      const leaveTools = AI_TOOLS.filter((tool) => ["getLeaveToday", "getPersonAvailability", "getUnavailableNextWeek", "getMyUpcomingLeave"].includes(tool.name));
      expect(leaveTools).toHaveLength(4);
      for (const tool of leaveTools) { expect(tool.selfAuthorizing).toBe(true); expect(tool.requiredCapabilities).toEqual(["canUseAI"]); }
      expect(getToolDefinitions(as(1, { caps: ["canUseAI"] })).map((d) => d.name)).toContain("getLeaveToday");
      expect(getToolDefinitions(as(1)).map((d) => d.name)).not.toContain("getLeaveToday");
   });

   it("refuses an unauthorized target and never resolves names outside the viewer's scope", async () => {
      const denied = await executeAITool("getPersonAvailability", { userId: 10 }, { user: as(99, { caps: ["canUseAI"] }) });
      expect(denied.result).toMatchObject({ error: expect.stringContaining("permission") });
      mocks.user.findMany.mockResolvedValue([]);
      const none = await executeAITool("getPersonAvailability", { name: "Someone" }, { user: as(99, { caps: ["canUseAI"] }) });
      expect(JSON.stringify(none.result)).toContain("No visible person");
      expect(mocks.user.findMany.mock.calls.at(-1)?.[0].where.id).toEqual({ in: [99] });
   });

   it("has no write tool for leave", () => {
      expect(AI_TOOLS.filter((tool) => /leave/i.test(tool.name) && /^(submit|approve|reject|cancel|create|update)/i.test(tool.name))).toHaveLength(0);
   });
});

describe("F3 Attention Centre: only actionable leave items", () => {
   const pending = (id: number, startOffset: number) => ({ id, startDate: addCalendarDays(today, startOffset), endDate: addCalendarDays(today, startOffset), startPortion: "FULL_DAY" as const, endPortion: "FULL_DAY" as const, submittedAt: today, user: { id: 100 + id, fullName: `P${id}` } });
   it("urgent requests are warnings, later ones collapse into one info item, nothing pending means nothing", () => {
      const items: AttentionItem[] = [];
      addLeaveApprovalAttentionItems(items, [pending(1, 1), pending(2, 20), pending(3, 30)]);
      expect(items.filter((i) => i.severity === "WARNING")).toHaveLength(1);
      expect(items.filter((i) => i.severity === "INFO")).toHaveLength(1);
      expect(items.every((i) => i.actionUrl === "/leave/approvals" && i.sourceModule === "LEAVE")).toBe(true);
      const none: AttentionItem[] = [];
      addLeaveApprovalAttentionItems(none, []);
      expect(none).toHaveLength(0);
   });
});
