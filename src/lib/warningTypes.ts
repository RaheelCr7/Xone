// No "server-only" here and no server-side imports — this file is shared
// by client components (e.g. WarningBadge) as well as server code.

export type WarningStatus = "ON_TRACK" | "CAUTION" | "REVIEW_TRIGGERED" | "NO_DATA";

export const WARNING_LABEL: Record<WarningStatus, string> = {
  ON_TRACK: "On track",
  CAUTION: "Caution",
  REVIEW_TRIGGERED: "Performance review triggered",
  NO_DATA: "No approved scores yet",
};

/**
 * Pure decision logic, factored out of warnings.ts so it can be unit tested
 * without mocking Prisma. `recentApprovedPercents` must already be sorted
 * most-recent-first and capped at `consecutiveWeeks` (that's what
 * warnings.ts's DB query does before calling this).
 */
export function deriveWarningStatus(
  recentApprovedPercents: number[],
  dangerThresholdPercent: number,
  dangerConsecutiveWeeks: number,
): WarningStatus {
  if (recentApprovedPercents.length === 0) return "NO_DATA";

  const [latest] = recentApprovedPercents;
  if (latest >= dangerThresholdPercent) return "ON_TRACK";

  const allBelowThreshold =
    recentApprovedPercents.length === dangerConsecutiveWeeks &&
    recentApprovedPercents.every((p) => p < dangerThresholdPercent);

  return allBelowThreshold ? "REVIEW_TRIGGERED" : "CAUTION";
}
