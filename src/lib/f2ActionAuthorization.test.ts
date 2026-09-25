import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

let caps: string[] = [];
vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(async () => ({ id: 11, caps })),
   requireCapability: vi.fn(async (capability: string) => {
      if (!caps.includes(capability)) throw new Error("REDIRECT:/");
      return { id: 11, caps };
   }),
   hasCapability: vi.fn((_user: unknown, capability: string) => caps.includes(capability)),
   isSuperAdmin: vi.fn(() => false),
}));
vi.mock("@/lib/performance/scoringOwnership", () => ({ authorizeScoring: vi.fn() }));
vi.mock("@/lib/performance/scoreOverride", () => ({
   overrideScore: vi.fn(async () => ({ revision: 2, averagePercent: 90 })),
   ScoreOverrideError: class ScoreOverrideError extends Error {},
}));
vi.mock("@/lib/scoring", () => ({
   resolveReviewPeriod: vi.fn(async () => ({ id: 5, startDate: new Date("2026-03-02"), endDate: new Date("2026-03-09") })),
   getScoringTemplateForUser: vi.fn(async () => ({ items: [{ id: 12, text: "Delivery", weight: 100, order: 1, type: "MANUAL" }] })),
   submitWeeklyScore: vi.fn(async () => undefined),
   ScoreSubmissionError: class ScoreSubmissionError extends Error {},
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { submitScoreAction } from "@/app/team/[userId]/actions";
import { overrideScoreAction } from "@/app/performance/scores/[scoreId]/actions";
import { authorizeScoring } from "@/lib/performance/scoringOwnership";
import { submitWeeklyScore } from "@/lib/scoring";
import { overrideScore } from "@/lib/performance/scoreOverride";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const scoreForm = form({ targetUserId: "2", "kpi-12": "MET" });

describe("F2 scoring actions enforce ownership and capability", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, isActive: true } as never);
   });

   it("a Resource Manager without the Performance capability cannot score", async () => {
      caps = ["canViewResources", "canAssignResources", "canViewAllResources"];
      await expect(submitScoreAction(scoreForm)).rejects.toThrow(/REDIRECT:\/team\?error=.*Performance%20permission/);
      expect(submitWeeklyScore).not.toHaveBeenCalled();
   });

   it("a wrong Team Lead is denied by ownership even with the Performance capability", async () => {
      caps = ["canViewPerformanceDetail"];
      vi.mocked(authorizeScoring).mockResolvedValue({ allowed: false, code: "NOT_OWNER", message: "You are not the scoring owner for this person in this review period." });
      await expect(submitScoreAction(scoreForm)).rejects.toThrow(/REDIRECT:\/team\?error=.*not%20the%20scoring%20owner/);
      expect(submitWeeklyScore).not.toHaveBeenCalled();
   });

   it("the resolved owner may score", async () => {
      caps = ["canViewPerformanceDetail"];
      vi.mocked(authorizeScoring).mockResolvedValue({ allowed: true, ownerId: 11, source: "RESOLVED", ownership: null });
      await expect(submitScoreAction(scoreForm)).rejects.toThrow("REDIRECT:/team");
      expect(submitWeeklyScore).toHaveBeenCalledWith(expect.objectContaining({ scorerId: 11, targetUserId: 2, reviewPeriodId: 5 }));
   });
});

describe("F2 override action is Management-only", () => {
   beforeEach(() => vi.clearAllMocks());
   const overrideForm = form({ weeklyScoreId: "40", "kpi-12": "MET", reason: "Calibration correction after review", comment: "" });

   it.each([[[]], [["canViewResources", "canViewPerformanceDetail"]]])("actors without canManagePerformance are denied (%j)", async (actorCaps) => {
      caps = actorCaps as string[];
      await expect(overrideScoreAction(overrideForm)).rejects.toThrow("REDIRECT:/");
      expect(overrideScore).not.toHaveBeenCalled();
   });

   it("Management can override and is sent back to the score with a confirmation", async () => {
      caps = ["canManagePerformance"];
      await expect(overrideScoreAction(overrideForm)).rejects.toThrow("REDIRECT:/performance/scores/40?overridden=1");
      expect(overrideScore).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ weeklyScoreId: 40, reason: "Calibration correction after review", ratings: [{ templateItemId: 12, rating: "MET" }] }));
   });
});
