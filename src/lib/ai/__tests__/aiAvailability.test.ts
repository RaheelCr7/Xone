import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/chat/route";
import { isAIEnabled, createAIProvider } from "@/lib/ai/provider";
import { getToolDefinitions } from "@/lib/ai/toolRegistry";

vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(async () => ({ id: 7, isSuperAdmin: false })),
   hasCapability: vi.fn(() => true),
   isSuperAdmin: vi.fn(() => false),
}));
vi.mock("@/lib/ai/provider", () => ({
   isAIEnabled: vi.fn(),
   getAIHealthStatus: vi.fn(() => ({ status: "READY" })),
   getDefaultProviderConfig: vi.fn(() => ({ provider: "openai", model: "test" })),
   createAIProvider: vi.fn(),
}));
vi.mock("@/lib/ai/toolRegistry", () => ({ getToolDefinitions: vi.fn(() => []), executeAITool: vi.fn() }));
vi.mock("@/lib/ai/rateLimit", () => ({ rateLimitCheck: vi.fn(() => ({ allowed: true })) }));
vi.mock("@/lib/auditLog", () => ({ logAudit: vi.fn(async () => undefined) }));

function request() {
   return new Request("http://localhost/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "hello" }) });
}

describe("AI availability isolation", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.spyOn(console, "error").mockImplementation(() => undefined);
   });

   it("returns unavailable without invoking tools when AI is disabled", async () => {
      vi.mocked(isAIEnabled).mockReturnValue(false);
      const response = await POST(request());
      expect(response.status).toBe(503);
      expect(getToolDefinitions).not.toHaveBeenCalled();
   });

   it("returns unavailable when the configured provider fails", async () => {
      vi.mocked(isAIEnabled).mockReturnValue(true);
      vi.mocked(createAIProvider).mockReturnValue({ generate: vi.fn(async () => { throw new Error("Provider down"); }) } as never);
      const response = await POST(request());
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: expect.stringContaining("temporarily unavailable") });
   });
});
