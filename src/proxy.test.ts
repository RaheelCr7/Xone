import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";

const request = (url: string, cookie?: string) => new NextRequest(url, { headers: cookie ? { cookie } : {} });

describe("proxy (session cookie gate)", () => {
  it("sends a visitor without a session cookie to login, remembering where they were going", () => {
    const response = proxy(request("http://127.0.0.1:3000/leave/approvals?tab=mine"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/leave/approvals?tab=mine");
  });

  it("does not add a return path for the home page", () => {
    const location = new URL(proxy(request("http://127.0.0.1:3000/")).headers.get("location")!);
    expect(location.searchParams.has("next")).toBe(false);
  });

  it("lets a request with a session cookie through (full verification happens in requireUser)", () => {
    const response = proxy(request("http://127.0.0.1:3000/home", "session=anything"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  it("never matches login, API routes or static assets, so server-to-server callers are not redirected", () => {
    const matcher = new RegExp(`^${config.matcher[0].replace(/\(\?!/g, "(?!")}$`);
    for (const path of ["/login", "/api/cron/reminders", "/api/health", "/_next/static/x.js", "/favicon.ico"]) expect(matcher.test(path)).toBe(false);
    for (const path of ["/home", "/leave", "/admin/users"]) expect(matcher.test(path)).toBe(true);
  });
});
