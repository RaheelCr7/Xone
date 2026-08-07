import "server-only";
import { prisma } from "@/lib/prisma";
import type { WarningStatus } from "@/lib/warningTypes";
import { getScoringPolicy, type ScoringPolicyValues } from "@/lib/scoringPolicy";

export type { WarningStatus } from "@/lib/warningTypes";
export { WARNING_LABEL } from "@/lib/warningTypes";

/**
 * Reads the `dangerConsecutiveWeeks` most recent *approved* weekly scores
 * (by isoWeek, not necessarily calendar-adjacent — pending/rejected weeks
 * don't count and don't break the streak) to decide on-track / caution /
 * review-triggered. Only applies to roles with warningPolicyApplies set.
 * The threshold and consecutive-weeks count are admin-configurable via
 * ScoringPolicy (see src/lib/scoringPolicy.ts) — pass `policy` to avoid a
 * repeated lookup when computing this for many users at once.
 */
export async function computeWarningStatus(
  userId: number,
  warningPolicyApplies: boolean,
  policy?: ScoringPolicyValues,
): Promise<WarningStatus | null> {
  if (!warningPolicyApplies) return null;

  const { dangerThresholdPercent, dangerConsecutiveWeeks } = policy ?? (await getScoringPolicy());

  const recentApproved = await prisma.weeklyScore.findMany({
    where: { targetUserId: userId, status: "APPROVED" },
    orderBy: { isoWeek: "desc" },
    take: dangerConsecutiveWeeks,
    select: { averagePercent: true },
  });

  if (recentApproved.length === 0) return "NO_DATA";

  const [latest] = recentApproved;
  if (latest.averagePercent >= dangerThresholdPercent) return "ON_TRACK";

  const allBelowThreshold =
    recentApproved.length === dangerConsecutiveWeeks &&
    recentApproved.every((s) => s.averagePercent < dangerThresholdPercent);

  return allBelowThreshold ? "REVIEW_TRIGGERED" : "CAUTION";
}

export async function computeWarningStatuses(
  users: { id: number; warningPolicyApplies: boolean }[],
): Promise<Map<number, WarningStatus | null>> {
  const policy = await getScoringPolicy();
  const entries = await Promise.all(
    users.map(async (u) => [u.id, await computeWarningStatus(u.id, u.warningPolicyApplies, policy)] as const),
  );
  return new Map(entries);
}
