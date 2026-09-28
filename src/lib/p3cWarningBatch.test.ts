import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import { computeWarningStatuses } from "@/lib/warnings";

vi.mock("@/lib/scoringPolicy", () => ({ getScoringPolicy: vi.fn() }));

describe("batched warning status", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getScoringPolicy).mockResolvedValue({ dangerThresholdPercent: 60, dangerConsecutiveWeeks: 3, defaultReviewFrequency: "WEEKLY" });
   });

   it("preserves per-user warning semantics in one history read", async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue([
         { targetUserId: 1, isoWeek: "2026-W39", averagePercent: 0 },
         { targetUserId: 1, isoWeek: "2026-W38", averagePercent: 30 },
         { targetUserId: 1, isoWeek: "2026-W37", averagePercent: 50 },
         { targetUserId: 2, isoWeek: "2026-W39", averagePercent: 85 },
      ] as never);
      const statuses = await computeWarningStatuses([
         { id: 1, warningPolicyApplies: true },
         { id: 2, warningPolicyApplies: true },
         { id: 3, warningPolicyApplies: false },
         { id: 4, warningPolicyApplies: true },
      ]);
      expect(statuses).toEqual(new Map([[1, "REVIEW_TRIGGERED"], [2, "ON_TRACK"], [3, null], [4, "NO_DATA"]]));
      expect(prisma.$queryRaw).toHaveBeenCalledOnce();
   });

   it("does not query history when no role uses the warning policy", async () => {
      const statuses = await computeWarningStatuses([{ id: 1, warningPolicyApplies: false }]);
      expect(statuses.get(1)).toBeNull();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
   });
});
