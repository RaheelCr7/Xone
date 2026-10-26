import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { sendReminders } from "@/lib/reminders";
import { findCurrentReviewPeriod } from "@/lib/scoring";

vi.mock("@/lib/scoring", () => ({ findCurrentReviewPeriod: vi.fn() }));
vi.mock("@/lib/performance/scoringQueue", () => ({ getUnscoredWorkByOwner: vi.fn(async () => [{ ownerId: 11, email: null, fullNames: ["Employee"] }]) }));

describe("reminder in-app idempotency", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-09-23T12:00:00.000Z"));
      vi.mocked(findCurrentReviewPeriod).mockResolvedValue({ id: 43, label: "Monthly review", status: "SCORING", scoringDeadline: new Date("2026-09-22") } as never);
      vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 11, email: null, directReports: [{ id: 21, fullName: "Employee" }] }] as never);
      vi.mocked(prisma.weeklyScore.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.concern.findMany).mockResolvedValue([] as never);
   });

   it("stores only one notification identity across identical sweeps", async () => {
      const stored = new Set<string>();
      vi.mocked(prisma.notification.upsert).mockImplementation((async (args: { where: { idempotencyKey: string } }) => {
         stored.add(args.where.idempotencyKey);
         return { id: stored.size } as never;
      }) as never);
      await sendReminders();
      await sendReminders();
      expect(prisma.notification.upsert).toHaveBeenCalledTimes(2);
      expect(stored).toEqual(new Set(["reminder:unscored:43:11:2026-09-22"]));
   });
});
