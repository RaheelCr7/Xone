// Pure scoring math — deliberately free of "server-only"/Prisma imports so it
// can be unit tested directly (see scoreMath.test.ts) without needing to mock
// the database or a server-component-only context.
import type { Rating } from "@/generated/prisma/client";

export const RATING_PERCENT: Record<Rating, number> = {
  MET: 100,
  PARTIAL: 50,
  NOT_MET: 0,
};

export const RATING_LABEL: Record<Rating, string> = {
  MET: "Met",
  PARTIAL: "Partial",
  NOT_MET: "Not met",
};

export interface WeightedRating {
  rating: Rating;
  weight: number;
}

/**
 * Weighted average of ratings by each KPI's configured weight. Normalizes by
 * the actual sum of weights present (not a hardcoded 100) so scoring stays
 * correct even if a role's weights don't add up to exactly 100, or if every
 * weight is 0 (falls back to an equal-weight average).
 */
export function computeWeightedAverage(ratings: WeightedRating[]): number {
  const totalWeight = ratings.reduce((sum, r) => sum + r.weight, 0);
  if (totalWeight <= 0) {
    return ratings.reduce((sum, r) => sum + RATING_PERCENT[r.rating], 0) / ratings.length;
  }
  return ratings.reduce((sum, r) => sum + RATING_PERCENT[r.rating] * r.weight, 0) / totalWeight;
}
