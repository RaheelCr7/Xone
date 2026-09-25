import { afterEach, describe, expect, it, vi } from "vitest";
import { createAIProvider, getAIHealthStatus, getDefaultProviderConfig, OpenAICompatibleProvider } from "@/lib/ai/provider";

const ENV = { ...process.env };
afterEach(() => { process.env = { ...ENV }; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const config = { provider: "longcat", model: "LongCat-2.0", apiKey: "test-key-value", baseUrl: "https://api.longcat.chat/openai/v1", timeout: 30000, maxTokens: 2048 };
const respond = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, statusText: status === 200 ? "OK" : "Error" }));

describe("LongCat-2.0 through the OpenAI-compatible provider", () => {
   it("is configured with the existing AI_* variables and needs no provider-specific class", () => {
      process.env = { ...ENV, AI_ENABLED: "true", AI_PROVIDER: "longcat", AI_BASE_URL: "https://api.longcat.chat/openai/v1", AI_MODEL: "LongCat-2.0", AI_API_KEY: "test-key-value", AI_TIMEOUT: "30000" };
      expect(getDefaultProviderConfig()).toMatchObject({ provider: "longcat", model: "LongCat-2.0", baseUrl: "https://api.longcat.chat/openai/v1", timeout: 30000 });
      expect(createAIProvider(getDefaultProviderConfig())).toBeInstanceOf(OpenAICompatibleProvider);
      expect(getAIHealthStatus()).toMatchObject({ status: "READY", provider: "longcat", model: "LongCat-2.0", toolCalling: true });
   });

   it("is not READY without a key or a base URL", () => {
      process.env = { ...ENV, AI_ENABLED: "true", AI_PROVIDER: "longcat", AI_MODEL: "LongCat-2.0", AI_BASE_URL: "https://api.longcat.chat/openai/v1" };
      delete process.env.AI_API_KEY;
      expect(getAIHealthStatus()).toMatchObject({ status: "MISCONFIGURED", message: "API key missing" });
      process.env.AI_API_KEY = "k"; delete process.env.AI_BASE_URL;
      expect(getAIHealthStatus().status).toBe("MISCONFIGURED");
   });

   it("posts to <base>/chat/completions with the model, bearer auth and tool definitions", async () => {
      const fetchMock = respond({ choices: [{ message: { content: "ok" } }] });
      vi.stubGlobal("fetch", fetchMock);
      await new OpenAICompatibleProvider(config).generate([{ role: "user", content: "hi" }], [{ name: "getSharedResources", description: "d", inputSchema: { type: "object", properties: {} } }]);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("https://api.longcat.chat/openai/v1/chat/completions");
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key-value");
      const body = JSON.parse(init.body as string);
      expect(body.model).toBe("LongCat-2.0");
      expect(body.tools[0]).toEqual({ type: "function", function: { name: "getSharedResources", description: "d", parameters: { type: "object", properties: {} } } });
   });

   it("normalizes tool calls and never surfaces reasoning_content", async () => {
      vi.stubGlobal("fetch", respond({
         choices: [{ message: { content: "", reasoning_content: "PRIVATE-REASONING", tool_calls: [{ id: "c1", type: "function", function: { name: "getLeaveToday", arguments: "{\"date\":\"2026-10-01\"}" } }] } }],
         usage: { prompt_tokens: 12, completion_tokens: 3 },
      }));
      const result = await new OpenAICompatibleProvider(config).generate([{ role: "user", content: "who is on leave" }], []);
      expect(result.toolCalls).toEqual([{ id: "c1", name: "getLeaveToday", arguments: { date: "2026-10-01" } }]);
      expect(result.content).toBe("");
      expect(JSON.stringify(result)).not.toContain("PRIVATE-REASONING");
      expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 3 });
   });

   it("provider errors (401, 429, 5xx) carry only the status class, never the response body or the key", async () => {
      for (const status of [401, 403, 429, 503]) {
         vi.stubGlobal("fetch", vi.fn(async () => new Response("secret-body test-key-value internal trace", { status, statusText: "Provider says no" })));
         const error = await new OpenAICompatibleProvider(config).generate([{ role: "user", content: "hi" }], []).catch((e: Error) => e);
         expect((error as Error).message).toBe(`AI provider error: ${status} Provider says no`);
         expect((error as Error).message).not.toMatch(/secret-body|test-key-value|trace/);
      }
   });

   it("a request that exceeds the configured timeout is aborted, not left hanging", async () => {
      vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_, reject) => { init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))); })));
      const error = await new OpenAICompatibleProvider({ ...config, timeout: 20 }).generate([{ role: "user", content: "hi" }], []).catch((e: Error) => e);
      expect((error as Error).name).toBe("AbortError");
   });
});
