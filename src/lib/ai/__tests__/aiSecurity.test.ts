import { describe, expect, it, vi } from "vitest";
import { rateLimitCheck } from "@/lib/ai/rateLimit";
import { consumeRateLimit } from "@/lib/sharedRateLimit";
import { PROVIDER_COMPATIBILITY } from "@/lib/ai/provider";
import { getToolDefinitions, getToolNames } from "@/lib/ai/toolRegistry";

vi.mock("@/lib/sharedRateLimit", () => ({ consumeRateLimit: vi.fn(async () => ({ allowed: true })) }));

describe("Rate Limiting", () => {
   it("uses the shared per-user ten-request minute bucket", async () => {
      expect(await rateLimitCheck(9999)).toEqual({ allowed: true });
      expect(consumeRateLimit).toHaveBeenCalledWith("ai", "9999", 10, 60_000);
   });
});

describe("AI Provider Compatibility", () => {
   it("documents compatible providers", () => {
      expect(PROVIDER_COMPATIBILITY.openai).toBeDefined();
      expect(PROVIDER_COMPATIBILITY.openai.toolCalling).toBe(true);
      expect(PROVIDER_COMPATIBILITY.mock).toBeDefined();
      expect(PROVIDER_COMPATIBILITY.mock.toolCalling).toBe(true);
   });

   it("has base URL for OpenAI", () => {
      expect(PROVIDER_COMPATIBILITY.openai.baseUrl).toContain("openai.com");
   });

   it("supports LongCat via OpenAI-compatible mode", () => {
      expect(PROVIDER_COMPATIBILITY.longcat).toBeDefined();
      expect(PROVIDER_COMPATIBILITY.longcat.mode).toBe("openai-compatible");
   });
});

describe("AI Tool Security", () => {
   it("all tools have required capabilities defined", () => {
      const defs = getToolDefinitions();
      expect(defs.length).toBeGreaterThan(0);
      for (const def of defs) {
         expect(def.name).toBeTruthy();
         expect(def.description.length).toBeGreaterThan(10);
      }
   });

   it("tool names do not contain sensitive keywords", () => {
      const names = getToolNames();
      for (const name of names) {
         expect(name.toLowerCase()).not.toContain("password");
         expect(name.toLowerCase()).not.toContain("secret");
         expect(name.toLowerCase()).not.toContain("token");
      }
   });

   it("all tool names are unique", () => {
      const names = getToolNames();
      const unique = new Set(names);
      expect(names.length).toBe(unique.size);
   });
});
