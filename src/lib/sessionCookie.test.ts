import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionCookieSecure } from "./sessionCookie";

afterEach(() => vi.unstubAllEnvs());
describe("session cookie transport", () => {
  it("defaults production to HTTPS-only", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_COOKIE_SECURE", "");
    expect(sessionCookieSecure()).toBe(true);
  });
  it("allows an explicit trusted LAN HTTP override", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_COOKIE_SECURE", "false");
    expect(sessionCookieSecure()).toBe(false);
  });
  it("can require HTTPS in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SESSION_COOKIE_SECURE", "true");
    expect(sessionCookieSecure()).toBe(true);
  });
  it("does not disable production security for invalid values", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_COOKIE_SECURE", "no");
    expect(sessionCookieSecure()).toBe(true);
  });
});
