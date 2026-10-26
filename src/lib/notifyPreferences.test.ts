import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";
import { buildSetupSteps } from "@/lib/insights/setupChecklist";
import { normalizeQuery } from "@/lib/search";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

describe("notification preferences in notify()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "sender");
    vi.stubEnv("SMTP_PASSWORD", "test-secret");
    vi.mocked(prisma.notification.upsert).mockResolvedValue({ id: 1 } as never);
    vi.mocked(prisma.notificationSetting.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ role: { notificationsEnabled: true }, notificationDigest: false } as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(null as never);
    sendMail.mockResolvedValue(undefined);
  });
  const event = { userId: 11, to: "u@example.test", subject: "S", text: "T", link: "/x", idempotencyKey: "k:1" };

  it("emails by default", async () => {
    await notify("SCORE_APPROVED", event);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("a muted event sends no email but still writes the in-app notification", async () => {
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue({ emailEnabled: false } as never);
    await notify("SCORE_APPROVED", event);
    expect(sendMail).not.toHaveBeenCalled();
    expect(prisma.notification.upsert).toHaveBeenCalledOnce();
  });

  it("digest users get no immediate email but keep the in-app row", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ role: { notificationsEnabled: true }, notificationDigest: true } as never);
    await notify("SCORE_APPROVED", event);
    expect(sendMail).not.toHaveBeenCalled();
    expect(prisma.notification.upsert).toHaveBeenCalledOnce();
  });

  it("password-reset email ignores mute and digest choices", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ role: { notificationsEnabled: true }, notificationDigest: true } as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue({ emailEnabled: false } as never);
    await notify("PASSWORD_RESET", event);
    expect(sendMail).toHaveBeenCalledOnce();
  });
});

describe("setup checklist mapping", () => {
  it("is all DONE for passing findings and marks holidays for review when none are set", () => {
    const steps = buildSetupSteps([{ level: "PASS", area: "hierarchy", message: "Head of Delivery ok" }], { holidaysThisYear: 0 });
    expect(steps.map((step) => step.id)).toEqual(["hod", "leadership", "owners", "templates", "period", "capability", "leave"]);
    expect(steps.filter((step) => step.state !== "DONE").map((step) => step.id)).toEqual(["leave"]);
    expect(buildSetupSteps([], { holidaysThisYear: 3 }).every((step) => step.state === "DONE")).toBe(true);
  });

  it("turns a blocker into TODO on the matching step only", () => {
    const steps = buildSetupSteps([{ level: "BLOCKER", area: "hierarchy", message: "No active Head of Delivery." }], { holidaysThisYear: 1 });
    expect(steps.find((step) => step.id === "hod")?.state).toBe("TODO");
    expect(steps.filter((step) => step.state === "TODO")).toHaveLength(1);
  });
});

describe("search query normalisation", () => {
  it("trims, collapses whitespace and caps length", () => {
    expect(normalizeQuery("  a   b ")).toBe("a b");
    expect(normalizeQuery("x".repeat(500)).length).toBeLessThanOrEqual(100);
  });
});

describe("operational files", () => {
  const root = path.resolve(import.meta.dirname, "../..");
  it("CI runs type checks, lint, unit and database tests, and build", () => {
    const ci = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
    for (const step of ["tsc --noEmit", "tsconfig.test.json", "npm run lint", "npm test", "npm run test:db", "npm run build"]) expect(ci).toContain(step);
  });
  it("cron schedules include reminders, releases and the weekly digest", () => {
    const paths = (JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")).crons as { path: string }[]).map((cron) => cron.path);
    expect(paths).toEqual(expect.arrayContaining(["/api/cron/reminders", "/api/cron/process-releases", "/api/cron/digest"]));
  });
  it("health route exposes booleans only", () => {
    const route = fs.readFileSync(path.join(root, "src/app/api/health/route.ts"), "utf8");
    const envLines = route.split("\n").filter((line) => line.includes("process.env"));
    expect(envLines.length).toBeGreaterThan(0);
    for (const line of envLines) expect(line, line).toMatch(/!!|=== "true"/);
    expect(route).toContain("aiConfigured");
  });
  it("CSV export routes are permission-gated", () => {
    for (const file of ["src/app/resources/export/route.ts", "src/app/leave/team/export/route.ts", "src/app/admin/audit-log/export/route.ts"]) {
      expect(fs.readFileSync(path.join(root, file), "utf8"), file).toMatch(/getCurrentUser|requireUser|hasCapability/);
    }
  });
});
