import "server-only";
import { prisma } from "@/lib/prisma";
import type { SystemRole } from "@/generated/prisma/client";

export type WarningStatus = "ON_TRACK" | "CAUTION" | "REVIEW_TRIGGERED" | "NO_DATA";

export const WARNING_LABEL: Record<WarningStatus, string> = {
  ON_TRACK: "On track",
  CAUTION: "Caution",
  REVIEW_TRIGGERED: "Performance review triggered",
  NO_DATA: "No approved scores yet",
};

// Applies only to Developers and Team Leads, per policy.
const POLICY_ROLES: SystemRole[] = ["DEVELOPER", "TEAM_LEAD"];

const LOW_SCORE_THRESHOLD = 60;

/**
 * Reads the two most recent *approved* weekly scores (by isoWeek, not
 * necessarily calendar-adjacent — pending/rejected weeks don't count and
 * don't break the streak) to decide on-track / caution / review-triggered.
 */
export async function computeWarningStatus(
  userId: number,
  role: SystemRole,
): Promise<WarningStatus | null> {
  if (!POLICY_ROLES.includes(role)) return null;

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
  users: { id: number; role: SystemRole }[],
): Promise<Map<number, WarningStatus | null>> {
  const entries = await Promise.all(
    users.map(async (u) => [u.id, await computeWarningStatus(u.id, u.role)] as const),
  );
  return new Map(entries);
}
