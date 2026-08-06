import "server-only";
import { prisma } from "@/lib/prisma";
import type { WarningStatus } from "@/lib/warningTypes";

export type { WarningStatus } from "@/lib/warningTypes";
export { WARNING_LABEL } from "@/lib/warningTypes";

const LOW_SCORE_THRESHOLD = 60;

/**
 * Reads the two most recent *approved* weekly scores (by isoWeek, not
 * necessarily calendar-adjacent — pending/rejected weeks don't count and
 * don't break the streak) to decide on-track / caution / review-triggered.
 * Only applies to roles with warningPolicyApplies set.
 */
export async function computeWarningStatus(
  userId: number,
  warningPolicyApplies: boolean,
): Promise<WarningStatus | null> {
  if (!warningPolicyApplies) return null;

  const recentApproved = await prisma.weeklyScore.findMany({
    where: { targetUserId: userId, status: "APPROVED" },
    orderBy: { isoWeek: "desc" },
    take: 2,
    select: { averagePercent: true },
  });

  if (recentApproved.length === 0) return "NO_DATA";

  const [latest, secondLatest] = recentApproved;
  if (latest.averagePercent >= LOW_SCORE_THRESHOLD) return "ON_TRACK";
  if (secondLatest && secondLatest.averagePercent < LOW_SCORE_THRESHOLD) return "REVIEW_TRIGGERED";
  return "CAUTION";
}

export async function computeWarningStatuses(
  users: { id: number; warningPolicyApplies: boolean }[],
): Promise<Map<number, WarningStatus | null>> {
  const entries = await Promise.all(
    users.map(async (u) => [u.id, await computeWarningStatus(u.id, u.warningPolicyApplies)] as const),
  );
  return new Map(entries);
}
