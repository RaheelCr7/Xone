import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserWithRole } from "@/lib/auth";
import type { AIMessage, AIResponse } from "@/lib/ai/provider";

const generate = vi.fn<(messages: AIMessage[]) => Promise<AIResponse>>();
const currentUser = { value: { id: 1, caps: ["canUseAI"], role: { isTopOfHierarchy: false } } as unknown as UserWithRole };

vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(async () => currentUser.value),
   hasCapability: vi.fn((user: { caps?: string[]; superAdmin?: boolean }, capability: string) => user.superAdmin === true || user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
}));
vi.mock("@/lib/ai/rateLimit", () => ({ rateLimitCheck: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/lib/auditLog", () => ({ logAudit: vi.fn(async () => undefined) }));
vi.mock("@/lib/ai/provider", async (importOriginal) => {
   const original = await importOriginal<typeof import("@/lib/ai/provider")>();
   return { ...original, isAIEnabled: () => true, createAIProvider: () => ({ generate }) };
});

import { POST } from "@/app/api/ai/chat/route";
import { executeAITool, getToolDefinitions } from "@/lib/ai/toolRegistry";

const ask = async (question: string) => {
   const response = await POST(new Request("http://x/api/ai/chat", { method: "POST", body: JSON.stringify({ question }), headers: { "Content-Type": "application/json" } }));
   return { status: response.status, body: await response.json() as Record<string, unknown> };
};
const as = (id: number, caps: string[] = []) => ({ id, caps, role: { isTopOfHierarchy: false } }) as unknown as UserWithRole;

beforeEach(() => {
   generate.mockReset();
   currentUser.value = as(1, ["canUseAI"]);
});

describe("F4 AI failure behavior (route level)", () => {
   it("a provider failure is a bounded 503 with no internals leaked", async () => {
      generate.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:443 at Object.<anonymous> (/srv/app/secret.ts:12) sk-live-ABC123"));
      const { status, body } = await ask("Who is on leave today in the Artea team?");
      expect(status).toBe(503);
      expect(JSON.stringify(body)).toBe(JSON.stringify({ error: "XD Resource Portal AI is temporarily unavailable. Please try again later." }));
      expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|sk-live|secret\.ts|at Object/);
   });

   it("a provider that never answers times out instead of hanging", async () => {
      vi.useFakeTimers();
      generate.mockImplementation(() => new Promise(() => undefined));
      const pending = ask("Who is on leave today in the Artea team?");
      await vi.advanceTimersByTimeAsync(46_000);
      const { status } = await pending;
      vi.useRealTimers();
      expect(status).toBe(503);
   });

   it("a failing tool is reported as partial and its error is handed to the model, not swallowed as an empty success", async () => {
      generate
         .mockResolvedValueOnce({ content: "", toolCalls: [{ id: "1", name: "getPersonAvailability", arguments: { userId: 999 } }] })
         .mockResolvedValueOnce({ content: "I could not retrieve that person's availability.", toolCalls: [] });
      const { status, body } = await ask("Is user 999 available?");
      expect(status).toBe(200);
      expect(body.partial).toBe(true);
      const toolMessage = generate.mock.calls[1][0].find((message) => message.role === "tool");
      expect(toolMessage?.content).toContain("could not retrieve");
      expect(toolMessage?.content).not.toMatch(/iterable|prisma|stack/i);
   });

   it("a healthy tool returning zero rows is NOT reported as partial or failed, and the tool result is faithfully empty", async () => {
      const { prisma } = await import("@/lib/prisma");
      (prisma.leaveRequest.findMany as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      (prisma.user.findMany as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      generate
         .mockResolvedValueOnce({ content: "", toolCalls: [{ id: "1", name: "getMyUpcomingLeave", arguments: {} }] })
         .mockResolvedValueOnce({ content: "You have no upcoming leave.", toolCalls: [] });
      const { body } = await ask("What is my upcoming leave?");
      expect(body.partial).toBe(false);
      expect(generate.mock.calls[1][0].find((message) => message.role === "tool")?.content).toBe("[]");
   });

   it("an internal-data question answered without any tool is replaced by an honest refusal (no ungrounded answer)", async () => {
      generate.mockResolvedValue({ content: "Alice and Bob are on leave today.", toolCalls: [] });
      const { body } = await ask("Who is on leave today in the Artea team?");
      expect(body.content).toBe("I don't have authorized XD Resource Portal data for that.");
   });

   it("rejects oversized questions and history before reaching the provider", async () => {
      expect((await ask("x".repeat(2001))).status).toBe(400);
      expect(generate).not.toHaveBeenCalled();
   });
});

describe("F4 AI authorization by persona", () => {
   it("an Employee (canUseAI only) cannot reach organization-wide or admin data", async () => {
      const employee = as(5, ["canUseAI"]);
      for (const tool of ["searchWorkforce", "getManagement360", "getManagementAttention", "getBenchResources", "getSkillIntelligence", "getFutureOverallocation", "getOpenResourceRequests", "getPerson360", "getTeamLead360"]) {
         const result = await executeAITool(tool, tool === "getPerson360" ? { userId: 6 } : {}, { user: employee });
         expect(result.result, tool).toBeNull();
         expect(result.error, tool).toMatch(/permission/i);
      }
      const readiness = await executeAITool("getProjectLeadershipReadiness", {}, { user: employee });
      expect(readiness.result).toMatchObject({ error: expect.stringMatching(/permission/i) });
      expect(getToolDefinitions(employee).map((tool) => tool.name)).toEqual(expect.arrayContaining(["getLeaveToday", "getMyUpcomingLeave", "getPersonAvailability", "getProjectLeadershipReadiness"]));
      expect(getToolDefinitions(employee).map((tool) => tool.name)).not.toEqual(expect.arrayContaining(["searchWorkforce", "getManagement360"]));
   });

   it("nobody can use AI without canUseAI, and no tool exposes admin configuration", async () => {
      const noAI = as(7, ["canViewResources", "canViewAllResources"]);
      expect((await executeAITool("getBenchResources", {}, { user: noAI })).error).toMatch(/permission/i);
      const all = getToolDefinitions(as(8, ["canUseAI"])).length;
      expect(all).toBeGreaterThan(0);
      const names = JSON.stringify(getToolDefinitions({ ...as(9), superAdmin: true } as unknown as UserWithRole));
      expect(names).not.toMatch(/password|admin-?role|smtp|session|token|credential/i);
   });

   it("another employee's private Performance is refused, including through the person 360 composition", async () => {
      const peer = as(11, ["canUseAI", "canViewResources", "canUseAIResourceQuery", "canUseAIPerformanceQuery"]);
      const result = await executeAITool("getPerson360", { userId: 12 }, { user: peer });
      expect(result.result).toBeNull();
      expect(result.error).toMatch(/permission/i);
   });
});
