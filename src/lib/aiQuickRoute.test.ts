import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserWithRole } from "@/lib/auth";
import type { AIMessage, AIResponse } from "@/lib/ai/provider";
import { prisma } from "@/lib/prisma";

const generate = vi.fn<(messages: AIMessage[]) => Promise<AIResponse>>();
const currentUser = { value: { id: 1, caps: ["canUseAI"], role: { isTopOfHierarchy: false } } as unknown as UserWithRole };

vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(async () => currentUser.value),
   hasCapability: vi.fn((user: { caps?: string[] }, capability: string) => user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn(() => false),
}));
vi.mock("@/lib/ai/rateLimit", () => ({ rateLimitCheck: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/lib/auditLog", () => ({ logAudit: vi.fn(async () => undefined) }));
vi.mock("@/lib/ai/provider", async (importOriginal) => {
   const original = await importOriginal<typeof import("@/lib/ai/provider")>();
   return { ...original, isAIEnabled: () => true, createAIProvider: () => ({ generate }) };
});

import { POST } from "@/app/api/ai/chat/route";
import { POST as feedbackPost } from "@/app/api/ai/feedback/route";

const ask = async (question: string) => {
   const response = await POST(new Request("http://x/api/ai/chat", { method: "POST", body: JSON.stringify({ question }), headers: { "Content-Type": "application/json" } }));
   return { status: response.status, body: await response.json() as Record<string, unknown> };
};
const db = prisma as unknown as { aIInteraction: Record<string, ReturnType<typeof vi.fn>>; leaveRequest: Record<string, ReturnType<typeof vi.fn>>; projectResourceAssignment: Record<string, ReturnType<typeof vi.fn>>; user: Record<string, ReturnType<typeof vi.fn>> };

beforeEach(() => {
   vi.clearAllMocks();
   generate.mockReset();
   delete process.env.AI_DAILY_LIMIT_PER_USER;
   currentUser.value = { id: 1, caps: ["canUseAI"], role: { isTopOfHierarchy: false } } as unknown as UserWithRole;
   db.aIInteraction.create.mockResolvedValue({ id: 77 });
   db.aIInteraction.count.mockResolvedValue(0);
   db.leaveRequest.findMany.mockResolvedValue([]);
   db.projectResourceAssignment.findMany.mockResolvedValue([]);
   db.user.findMany.mockResolvedValue([]);
});

describe("quick answers through the route", () => {
   it("answers a common question from the tool without calling the model, and logs it as a quick answer", async () => {
      const { status, body } = await ask("Who is on leave today?");
      expect(status).toBe(200);
      expect(body).toMatchObject({ content: "No one is on leave today.", quick: true, partial: false, interactionId: 77, tokens: { input: 0, output: 0 } });
      expect(generate).not.toHaveBeenCalled();
      expect(db.aIInteraction.create.mock.calls[0][0].data).toMatchObject({ quickAnswer: true, userId: 1 });
   });

   it("a quick question the user may not ask gets a plain refusal, marked partial, with no data", async () => {
      const { body } = await ask("Who is on bench?");
      expect(body).toMatchObject({ content: "I can't share that with your account.", partial: true, quick: true });
      expect(generate).not.toHaveBeenCalled();
   });

   it("other questions still go to the model", async () => {
      generate.mockResolvedValue({ content: "Hello.", toolCalls: [] });
      const { body } = await ask("Tell me a joke about the team");
      expect(generate).toHaveBeenCalled();
      expect(body.quick).toBeUndefined();
   });
});

describe("daily guardrail", () => {
   it("stops model questions at the limit with a clear message, but never blocks quick answers", async () => {
      process.env.AI_DAILY_LIMIT_PER_USER = "5";
      db.aIInteraction.count.mockResolvedValue(5);
      const blocked = await ask("Tell me about the forecast");
      expect(blocked.status).toBe(429);
      expect(String(blocked.body.error)).toMatch(/limit of 5/);
      expect(generate).not.toHaveBeenCalled();
      expect((await ask("Who is on leave today?")).status).toBe(200);
      expect(db.aIInteraction.count.mock.calls[0][0].where).toMatchObject({ userId: 1, quickAnswer: false });
   });

   it("0 means unlimited", async () => {
      process.env.AI_DAILY_LIMIT_PER_USER = "0";
      db.aIInteraction.count.mockResolvedValue(9999);
      generate.mockResolvedValue({ content: "ok", toolCalls: [] });
      expect((await ask("Tell me about the forecast")).status).toBe(200);
   });
});

describe("feedback endpoint", () => {
   const post = (body: unknown) => feedbackPost(new Request("http://x/api/ai/feedback", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

   it("stores thumbs up/down only on the caller's own answer", async () => {
      db.aIInteraction.updateMany.mockResolvedValue({ count: 1 });
      expect((await post({ interactionId: 5, feedback: "DOWN" })).status).toBe(200);
      expect(db.aIInteraction.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 5, userId: 1 }, data: { feedback: "DOWN" } });
      db.aIInteraction.updateMany.mockResolvedValue({ count: 0 });
      expect((await post({ interactionId: 6, feedback: "UP" })).status).toBe(404);
   });

   it("rejects anything that is not UP or DOWN for a valid id", async () => {
      expect((await post({ interactionId: 5, feedback: "MAYBE" })).status).toBe(400);
      expect((await post({ interactionId: "x", feedback: "UP" })).status).toBe(400);
      expect(db.aIInteraction.updateMany).not.toHaveBeenCalled();
   });
});
