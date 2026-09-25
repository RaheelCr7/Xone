import "server-only";
import { prisma } from "@/lib/prisma";
import { deriveWarningStatus, type WarningStatus } from "@/lib/warningTypes";
import { getScoringPolicy, type ScoringPolicyValues } from "@/lib/scoringPolicy";
import { Prisma } from "@/generated/prisma/client";

export type { WarningStatus } from "@/lib/warningTypes";
export { WARNING_LABEL } from "@/lib/warningTypes";

/**
 * Reads the `dangerConsecutiveWeeks` most recent *approved* reviews
 * (by ReviewPeriod.startDate, not necessarily calendar-adjacent — pending/rejected periods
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
    orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
    take: dangerConsecutiveWeeks,
    select: { averagePercent: true },
  });

  return deriveWarningStatus(
    recentApproved.map((s) => s.averagePercent),
    dangerThresholdPercent,
    dangerConsecutiveWeeks,
  );
}

export async function computeWarningStatuses(
  users: { id: number; warningPolicyApplies: boolean }[],
): Promise<Map<number, WarningStatus | null>> {
  const result = new Map<number, WarningStatus | null>(users.map((user) => [user.id, null]));
  const eligibleIds = [...new Set(users.filter((user) => user.warningPolicyApplies).map((user) => user.id))];
  if (eligibleIds.length === 0) return result;
  const policy = await getScoringPolicy();
  const recent = await prisma.$queryRaw<{ targetUserId: number; averagePercent: number; periodStart: Date }[]>(Prisma.sql`
    SELECT targetUserId, averagePercent, periodStart FROM (
      SELECT ws.targetUserId, ws.averagePercent, COALESCE(rp.startDate, ws.submittedAt) AS periodStart,
             ROW_NUMBER() OVER (PARTITION BY ws.targetUserId ORDER BY COALESCE(rp.startDate, ws.submittedAt) DESC, ws.id DESC) AS score_rank
      FROM WeeklyScore ws LEFT JOIN ReviewPeriod rp ON rp.id = ws.reviewPeriodId
      WHERE ws.status = 'APPROVED' AND ws.targetUserId IN (${Prisma.join(eligibleIds)})
    ) ranked WHERE score_rank <= ${policy.dangerConsecutiveWeeks}
    ORDER BY targetUserId, periodStart DESC
  `);
  const scoresByUser = new Map<number, number[]>();
  for (const score of recent) {
    const scores = scoresByUser.get(score.targetUserId) ?? [];
    scores.push(score.averagePercent);
    scoresByUser.set(score.targetUserId, scores);
  }
  for (const id of eligibleIds) result.set(id, deriveWarningStatus(scoresByUser.get(id) ?? [], policy.dangerThresholdPercent, policy.dangerConsecutiveWeeks));
  return result;
}
