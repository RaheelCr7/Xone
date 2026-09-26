import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { sendReminders } from "@/lib/reminders";
import { notify } from "@/lib/email";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getUnscoredWorkByOwner } from "@/lib/performance/scoringQueue";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/scoring", () => ({ findCurrentReviewPeriod: vi.fn() }));
vi.mock("@/lib/performance/scoringQueue", () => ({ getUnscoredWorkByOwner: vi.fn(async () => [{ ownerId: 11, email: null, fullNames: ["Employee"] }]) }));

describe("P3C reminder frequency and identity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-23T12:00:00.000Z"));
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 11, email: null, directReports: [{ id: 21, fullName: "Employee" }] }] as never);
    vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.concern.findMany).mockResolvedValue([] as never);
  });

  it.each(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUAL"] as const)("uses the %s review period deadline and stable recipient identity", async (type) => {
    vi.mocked(findCurrentReviewPeriod).mockResolvedValue({ id: 43, type, label: `${type} review`, status: "SCORING", scoringDeadline: new Date("2026-09-23T11:00:00.000Z") } as never);
    await sendReminders();
    await sendReminders();
    expect(findCurrentReviewPeriod).toHaveBeenCalledWith(new Date("2026-09-23T12:00:00.000Z"));
    // F2: the unscored sweep is owner-based and keyed by the review period identity.
    expect(getUnscoredWorkByOwner).toHaveBeenCalledWith(expect.objectContaining({ id: 43 }));
    const calls = vi.mocked(notify).mock.calls.filter(([event]) => event === "REMINDER_UNSCORED_TEAM");
    expect(calls).toHaveLength(2);
    for (const [, params] of calls) {
      expect(params).toMatchObject({ userId: 11, to: null, link: "/team", idempotencyKey: "reminder:unscored:43:11:2026-09-23" });
      expect(params.subject).toContain(`${type} review`);
      expect(params.text).toContain("Employee");
    }
  });

  it("does not send an unscored reminder while the deadline is more than 48 hours away", async () => {
    vi.mocked(findCurrentReviewPeriod).mockResolvedValue({ id: 44, label: "Quarterly review", status: "SCORING", scoringDeadline: new Date("2026-09-30T13:00:00.000Z") } as never);
    await sendReminders();
    expect(notify).not.toHaveBeenCalled();
  });

  it("sends one grouped 'due soon' heads-up per owner inside the 48 hours before the deadline, with its own key", async () => {
    vi.mocked(findCurrentReviewPeriod).mockResolvedValue({ id: 44, label: "Quarterly review", status: "SCORING", scoringDeadline: new Date("2026-09-24T13:00:00.000Z") } as never);
    vi.mocked(getUnscoredWorkByOwner).mockResolvedValue([{ ownerId: 11, email: null, fullNames: ["Ann", "Bob"] }] as never);
    await sendReminders();
    const calls = vi.mocked(notify).mock.calls.filter(([event]) => event === "REMINDER_UNSCORED_TEAM");
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({ userId: 11, idempotencyKey: "reminder:unscored:44:11:2026-09-24:soon" });
    expect(calls[0][1].subject).toContain("due soon");
    expect(calls[0][1].text).toContain("Ann, Bob");
  });

  it("routes stale approval to the current approver with a stable score key", async () => {
    vi.mocked(findCurrentReviewPeriod).mockResolvedValue(null as never);
    vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([{ id: 8, isoWeek: "2026-W38", currentApproverId: 77, targetUser: { fullName: "Employee" }, reviewPeriod: { label: "Monthly review", approvalDeadline: new Date("2026-09-20T00:00:00.000Z") } }] as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 77, email: null } as never);
    await sendReminders();
    expect(notify).toHaveBeenCalledWith("REMINDER_STALE_APPROVAL", expect.objectContaining({ userId: 77, to: null, link: "/approvals", idempotencyKey: "reminder:approval:8:77:2026-09-20" }));
  });

  it("does not treat a review-period service failure as no current period", async () => {
    vi.mocked(findCurrentReviewPeriod).mockRejectedValue(new Error("database unavailable"));
    await expect(sendReminders()).rejects.toThrow("database unavailable");
    expect(notify).not.toHaveBeenCalled();
  });
});
