import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/reminders", () => ({ sendReminders: vi.fn(async () => ({ unscoredTeamReminders: 2, staleApprovalReminders: 1 })) }));
vi.mock("@/lib/digest", () => ({ sendWeeklyDigests: vi.fn(async () => ({ sent: 3 })) }));
vi.mock("@/lib/resourceReleases", () => ({ processDueReleases: vi.fn(async () => 4), activateDueAssignments: vi.fn(async () => 2) }));

import * as reminders from "./reminders/route";
import * as digest from "./digest/route";
import * as releases from "./process-releases/route";

const routes = { reminders, digest, "process-releases": releases };
const request = (headers: Record<string, string> = {}, method = "GET") => new Request("http://127.0.0.1:3000/api/cron/x", { method, headers });

describe.each(Object.entries(routes))("/api/cron/%s", (_name, route) => {
  beforeEach(() => vi.stubEnv("CRON_SECRET", "s3cret"));
  afterEach(() => vi.unstubAllEnvs());

  it("is disabled (501) when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await route.GET(request({ authorization: "Bearer s3cret" }))).status).toBe(501);
  });

  it("rejects a missing or wrong secret", async () => {
    expect((await route.GET(request())).status).toBe(401);
    expect((await route.POST(request({ "x-cron-secret": "nope" }, "POST"))).status).toBe(401);
  });

  it("runs the job for Vercel's bearer header and for the manual header", async () => {
    const viaBearer = await route.GET(request({ authorization: "Bearer s3cret" }));
    expect(viaBearer.status).toBe(200);
    expect(await viaBearer.json()).toMatchObject({ ok: true });
    const viaHeader = await route.POST(request({ "x-cron-secret": "s3cret" }, "POST"));
    expect(viaHeader.status).toBe(200);
  });
});
