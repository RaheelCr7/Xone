import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

let forwardedFor: string | null = "10.9.9.9, 203.0.113.9";
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: (name: string) => (name === "x-forwarded-for" ? forwardedFor : null) })),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("@/lib/auth", () => ({
  establishSession: vi.fn(async () => undefined),
  hashPassword: vi.fn(async () => "$dummy-hash"),
  verifyPassword: vi.fn(async (password: string, hash: string) => hash === "$real-hash" && password === "correct horse"),
}));
vi.mock("@/lib/sharedRateLimit", () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true })),
  clearRateLimit: vi.fn(async () => undefined),
}));

import { loginAction } from "./actions";
import { establishSession, verifyPassword } from "@/lib/auth";
import { clearRateLimit, consumeRateLimit } from "@/lib/sharedRateLimit";
import { IP_ATTEMPT_LIMIT, USERNAME_ATTEMPT_LIMIT } from "@/lib/loginThrottle";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const activeUser = { id: 7, username: "raheel", passwordHash: "$real-hash", isActive: true, isSuspended: false };

describe("loginAction throttling and redirect-back", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forwardedFor = "10.9.9.9, 203.0.113.9";
    vi.mocked(consumeRateLimit).mockResolvedValue({ allowed: true });
    vi.mocked(prisma.user.findUnique).mockResolvedValue(activeUser as never);
  });

  it("counts the attempt against the proxy-appended address (last X-Forwarded-For entry), not a client-supplied one", async () => {
    forwardedFor = "198.51.100.77";
    await expect(loginAction(form({ username: "raheel", password: "correct horse" }))).rejects.toThrow("REDIRECT:/home");
    forwardedFor = "1.1.1.1, 198.51.100.77";
    await expect(loginAction(form({ username: "raheel", password: "correct horse" }))).rejects.toThrow("REDIRECT:/home");
    forwardedFor = "2.2.2.2, 3.3.3.3, 198.51.100.77";
    await expect(loginAction(form({ username: "raheel", password: "correct horse" }))).rejects.toThrow("REDIRECT:/home");
    const ipKeys = vi.mocked(consumeRateLimit).mock.calls.filter(([scope]) => scope === "login-ip").map(([, key]) => key);
    expect(ipKeys).toEqual(["198.51.100.77", "198.51.100.77", "198.51.100.77"]);
  });

  it("counts the attempt against the client's address and the username", async () => {
    await expect(loginAction(form({ username: "Raheel", password: "correct horse" }))).rejects.toThrow("REDIRECT:/home");
    expect(consumeRateLimit).toHaveBeenCalledWith("login-ip", "203.0.113.9", IP_ATTEMPT_LIMIT, expect.any(Number), expect.anything());
    expect(consumeRateLimit).toHaveBeenCalledWith("login", "raheel", USERNAME_ATTEMPT_LIMIT, expect.any(Number), expect.anything());
    expect(clearRateLimit).toHaveBeenCalledWith("login", "raheel");
    expect(establishSession).toHaveBeenCalledWith(7);
  });

  it("refuses when the address bucket is exhausted, before touching the password", async () => {
    vi.mocked(consumeRateLimit).mockImplementation(async (scope) => ({ allowed: scope !== "login-ip", retryAfter: 60 }));
    await expect(loginAction(form({ username: "raheel", password: "correct horse" }))).rejects.toThrow(/REDIRECT:\/login\?error=Too%20many%20login%20attempts/);
    expect(verifyPassword).not.toHaveBeenCalled();
    expect(establishSession).not.toHaveBeenCalled();
  });

  it("never locks a username out: an exhausted username bucket still lets the right password in", async () => {
    vi.useFakeTimers();
    vi.mocked(consumeRateLimit).mockImplementation(async (scope) => ({ allowed: scope !== "login" }));
    const attempt = loginAction(form({ username: "raheel", password: "correct horse" }));
    const outcome = expect(attempt).rejects.toThrow("REDIRECT:/home");
    await vi.runAllTimersAsync();
    await outcome;
    vi.useRealTimers();
    expect(establishSession).toHaveBeenCalledWith(7);
  });

  it("costs an unknown username the same bcrypt comparison as a wrong password", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    await expect(loginAction(form({ username: "nobody", password: "x" }))).rejects.toThrow(/Invalid%20username%20or%20password/);
    expect(verifyPassword).toHaveBeenCalledTimes(1);
    expect(verifyPassword).toHaveBeenCalledWith("x", "$dummy-hash");
    expect(establishSession).not.toHaveBeenCalled();
  });

  it("keeps a safe next path through failures and follows it on success", async () => {
    await expect(loginAction(form({ username: "raheel", password: "wrong", next: "/servicedesk/tickets/5" }))).rejects.toThrow(/REDIRECT:\/login\?error=.*&next=%2Fservicedesk%2Ftickets%2F5/);
    await expect(loginAction(form({ username: "raheel", password: "correct horse", next: "/servicedesk/tickets/5" }))).rejects.toThrow("REDIRECT:/servicedesk/tickets/5");
    await expect(loginAction(form({ username: "raheel", password: "correct horse", next: "https://evil.example" }))).rejects.toThrow("REDIRECT:/home");
  });

  it("falls back to a shared bucket when no address header is present", async () => {
    forwardedFor = null;
    await expect(loginAction(form({ username: "raheel", password: "correct horse" }))).rejects.toThrow("REDIRECT:/home");
    expect(consumeRateLimit).toHaveBeenCalledWith("login-ip", "local", IP_ATTEMPT_LIMIT, expect.any(Number), expect.anything());
  });
});
