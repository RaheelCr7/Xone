import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEnv, resetEnvCache } from "./env";

describe("getEnv", () => {
  beforeEach(() => {
    resetEnvCache();
    vi.stubEnv("DATABASE_URL", "mysql://u:p@localhost:3306/xone");
    vi.stubEnv("SESSION_SECRET", "test-secret");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("names every missing required variable", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("SESSION_SECRET", "");
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
    expect(() => getEnv()).toThrow(/SESSION_SECRET/);
  });

  it("treats blank optional values as unset and applies defaults", () => {
    vi.stubEnv("AI_TIMEOUT", "");
    vi.stubEnv("AI_MAX_TOKENS", "");
    vi.stubEnv("SMTP_PORT", "");
    vi.stubEnv("DATABASE_SSL", "");
    const env = getEnv();
    expect(env.AI_TIMEOUT).toBe(30_000);
    expect(env.AI_MAX_TOKENS).toBe(2048);
    expect(env.AI_DAILY_LIMIT_PER_USER).toBe(100);
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.DATABASE_SSL).toBe(false);
  });

  it("parses numbers and flags", () => {
    vi.stubEnv("AI_DAILY_LIMIT_PER_USER", "0");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("DATABASE_SSL", "true");
    const env = getEnv();
    expect(env.AI_DAILY_LIMIT_PER_USER).toBe(0);
    expect(env.SMTP_PORT).toBe(587);
    expect(env.DATABASE_SSL).toBe(true);
  });

  it("rejects malformed numbers instead of silently using NaN", () => {
    vi.stubEnv("AI_TIMEOUT", "soon");
    expect(() => getEnv()).toThrow(/AI_TIMEOUT/);
  });
});
