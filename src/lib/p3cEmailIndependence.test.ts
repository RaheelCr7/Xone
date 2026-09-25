import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/email";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

describe("P3C in-app notification independence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "sender");
    vi.stubEnv("SMTP_PASSWORD", "test-secret");
    vi.mocked(prisma.notification.upsert).mockResolvedValue({ id: 1 } as never);
    vi.mocked(prisma.notificationSetting.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ role: { notificationsEnabled: true } } as never);
    sendMail.mockResolvedValue(undefined);
  });

  const event = { userId: 11, subject: "Review due", text: "Please review", link: "/approvals", idempotencyKey: "review:8:11" };

  it("persists in-app notification when there is no email address", async () => {
    await notify("REMINDER_STALE_APPROVAL", { ...event, to: null });
    expect(prisma.notification.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { idempotencyKey: event.idempotencyKey }, create: expect.objectContaining({ userId: 11, link: "/approvals" }) }));
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("keeps the in-app notification when email delivery fails", async () => {
    sendMail.mockRejectedValueOnce(new Error("SMTP down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(notify("REMINDER_STALE_APPROVAL", { ...event, to: "user@example.test" })).resolves.toBeUndefined();
    expect(prisma.notification.upsert).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("persists in-app notification when email succeeds", async () => {
    await notify("REMINDER_STALE_APPROVAL", { ...event, to: "user@example.test" });
    expect(prisma.notification.upsert).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledOnce();
  });
});
