import "server-only";
import { prisma } from "@/lib/prisma";
import type { ReviewFrequency } from "@/generated/prisma/client";

const DEFAULT_DANGER_THRESHOLD_PERCENT = 60;
const DEFAULT_DANGER_CONSECUTIVE_WEEKS = 2;
const DEFAULT_REVIEW_FREQUENCY: ReviewFrequency = "WEEKLY";

export interface ScoringPolicyValues {
  dangerThresholdPercent: number;
  dangerConsecutiveWeeks: number;
  defaultReviewFrequency: ReviewFrequency;
}

export async function getScoringPolicy(): Promise<ScoringPolicyValues> {
  const policy = await prisma.scoringPolicy.findUnique({ where: { id: 1 } });
  return {
    dangerThresholdPercent: policy?.dangerThresholdPercent ?? DEFAULT_DANGER_THRESHOLD_PERCENT,
    dangerConsecutiveWeeks: policy?.dangerConsecutiveWeeks ?? DEFAULT_DANGER_CONSECUTIVE_WEEKS,
    defaultReviewFrequency: policy?.defaultReviewFrequency ?? DEFAULT_REVIEW_FREQUENCY,
  };
}
