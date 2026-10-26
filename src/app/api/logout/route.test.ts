import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ clearSession: vi.fn(async () => undefined) }));

import { POST } from "./route";
import { clearSession } from "@/lib/auth";

const post = (headers: Record<string, string>) => POST(new Request("http://127.0.0.1:3000/api/logout", { method: "POST", headers }));

describe("POST /api/logout (used by the IT Service Desk)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refuses a cross-site or missing Origin without touching the session", async () => {
    expect((await post({ host: "xd.example.com", origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ host: "xd.example.com" })).status).toBe(403);
    expect(clearSession).not.toHaveBeenCalled();
  });

  it("clears the session and redirects to the login page on the public host", async () => {
    const response = await post({ host: "127.0.0.1:3000", "x-forwarded-host": "xd.example.com", "x-forwarded-proto": "https", origin: "https://xd.example.com" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://xd.example.com/login");
    expect(clearSession).toHaveBeenCalledTimes(1);
  });
});
