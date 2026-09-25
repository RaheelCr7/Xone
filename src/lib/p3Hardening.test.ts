import { describe, expect, it, vi } from "vitest";
import { clearLoginFailures, consumeLoginAttempt } from "@/lib/loginThrottle";
import { clearRateLimit, consumeRateLimit } from "@/lib/sharedRateLimit";

vi.mock("@/lib/sharedRateLimit", () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true })),
  clearRateLimit: vi.fn(async () => undefined),
}));

describe("P3 login hardening", () => {
  it("uses the shared five-attempt policy and clears its bucket on success", async () => {
    const key = "alex:127.0.0.1";
    const now = new Date("2026-09-25T00:00:00.000Z");
    expect(await consumeLoginAttempt(key, now)).toEqual({ allowed: true });
    expect(consumeRateLimit).toHaveBeenCalledWith("login", key, 5, 900_000, { now, blockMs: 900_000 });
    await clearLoginFailures(key);
    expect(clearRateLimit).toHaveBeenCalledWith("login", key);
  });
});
