import { SCORING_ENABLED } from "@/lib/features";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
/**
 * Performance Public Service Contract
 * © 2026 Xpert Digital — XD Resource Portal public API for the Performance domain.
 */
/**
 * Performance Public Service Contract
 *
 * This is the authorized public interface for the Performance module.
 * Other modules (Resource Management, AI, Insights, HR) should use these
 * functions to access performance data. Do NOT query performance tables directly.
 *
 * Module: PERFORMANCE
 * Owner: Performance Domain
 * Consumers: Resource Management, AI, Insights, HR, Future Modules
 */

import "server-only";
import { prisma } from "@/lib/prisma";
import { getPersonalPerformance } from "@/lib/dashboard";
import { computeWarningStatus, type WarningStatus } from "@/lib/warnings";
import { deriveWarningStatus } from "@/lib/warningTypes";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import { hasCapability, isSuperAdmin, type UserWithRole } from "@/lib/auth";
import { canViewPerformanceUser, getPerformanceScope } from "@/lib/authorization";
import { Prisma } from "@/generated/prisma/client";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";

// ─── Public Types ───

export interface PerformanceSummary {
   userId: number;
   fullName: string;
   currentScore: number | null;
   previousScore: number | null;
   trend: "improving" | "declining" | "stable" | "no_data";
   warningStatus: WarningStatus | null;
   weeklyTrend: { isoWeek: string; percent: number }[];
}

export interface TeamPerformanceEntry {
   userId: number;
   fullName: string;
   roleName: string | null;
   departmentName: string | null;
   currentScore: number | null;
   warningStatus: WarningStatus | null;
}

export interface PerformanceHistoryEntry {
   isoWeek: string;
   averagePercent: number;
   status: string;
}

// ─── Public Functions ───

/**
 * Get a concise performance summary for a user.
 * Used by: Resource 360, AI, Insights
 */
export async function getPerformanceSummary(userId: number): Promise<PerformanceSummary | null> {
   if (!SCORING_ENABLED) return null;
   const user = await withAutomaticRelations(await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
   }));
   if (!user) return null;

   const performance = await getPersonalPerformance(userId);
   const warningStatus = await computeWarningStatus(userId, user.role?.warningPolicyApplies ?? false);

   const weeklyTrend = performance.weeklyTrend;
   const currentScore = weeklyTrend.length > 0 ? weeklyTrend[weeklyTrend.length - 1].percent : null;
   const previousScore = weeklyTrend.length > 1 ? weeklyTrend[weeklyTrend.length - 2].percent : null;

   let trend: PerformanceSummary["trend"] = "no_data";
   if (currentScore !== null && previousScore !== null) {
      if (currentScore > previousScore + 2) trend = "improving";
      else if (currentScore < previousScore - 2) trend = "declining";
      else trend = "stable";
   }

   return {
      userId: user.id,
      fullName: user.fullName,
      currentScore: currentScore !== null ? Math.round(currentScore) : null,
      previousScore: previousScore !== null ? Math.round(previousScore) : null,
      trend,
      warningStatus,
      weeklyTrend: weeklyTrend.slice(-12),
   };
}

export async function getAuthorizedPerformanceSummary(actor: UserWithRole, userId: number): Promise<PerformanceSummary | null> {
   if (!SCORING_ENABLED) return null;
   if (!(await canViewPerformanceUser(actor, userId))) return null;
   return getPerformanceSummary(userId);
}

async function getPerformanceSummariesBatch(userIds: number[]): Promise<Map<number, PerformanceSummary>> {
   if (!SCORING_ENABLED) return new Map();
   if (userIds.length === 0) return new Map();
   const policy = await getScoringPolicy();
   const historyLimit = Math.max(12, policy.dangerConsecutiveWeeks);
   const [users, recentScores] = await Promise.all([
      withAutomaticRelations(prisma.user.findMany({
         where: { id: { in: userIds }, isActive: true },
         select: { id: true, fullName: true, role: { select: { warningPolicyApplies: true } } },
      })),
      prisma.$queryRaw<{ targetUserId: number; isoWeek: string; averagePercent: number; periodStart: Date }[]>(Prisma.sql`
         SELECT targetUserId, isoWeek, averagePercent, periodStart FROM (
            SELECT ws.targetUserId, COALESCE(rp.label, ws.isoWeek) AS isoWeek, ws.averagePercent,
                   COALESCE(rp.startDate, ws.submittedAt) AS periodStart,
                   ROW_NUMBER() OVER (PARTITION BY ws.targetUserId ORDER BY COALESCE(rp.startDate, ws.submittedAt) DESC, ws.id DESC) AS score_rank
            FROM WeeklyScore ws LEFT JOIN ReviewPeriod rp ON rp.id = ws.reviewPeriodId
            WHERE ws.status = 'APPROVED' AND ws.targetUserId IN (${Prisma.join(userIds)})
         ) ranked
         WHERE score_rank <= ${historyLimit}
      `),
   ]);
   const scoresByUser = new Map<number, typeof recentScores>();
   for (const score of recentScores) {
      const scores = scoresByUser.get(score.targetUserId) ?? [];
      scores.push(score);
      scoresByUser.set(score.targetUserId, scores);
   }
   const summaries = new Map<number, PerformanceSummary>();
   for (const user of users) {
      const descending = (scoresByUser.get(user.id) ?? []).sort((a, b) => b.periodStart.getTime() - a.periodStart.getTime());
      const currentScore = descending[0]?.averagePercent ?? null;
      const previousScore = descending[1]?.averagePercent ?? null;
      let trend: PerformanceSummary["trend"] = "no_data";
      if (currentScore !== null && previousScore !== null) {
         trend = currentScore > previousScore + 2 ? "improving" : currentScore < previousScore - 2 ? "declining" : "stable";
      }
      summaries.set(user.id, {
         userId: user.id, fullName: user.fullName,
         currentScore: currentScore === null ? null : Math.round(currentScore),
         previousScore: previousScore === null ? null : Math.round(previousScore),
         trend,
         warningStatus: user.role?.warningPolicyApplies
            ? deriveWarningStatus(descending.slice(0, policy.dangerConsecutiveWeeks).map((score) => score.averagePercent), policy.dangerThresholdPercent, policy.dangerConsecutiveWeeks)
            : null,
         weeklyTrend: [...descending.slice(0, 12)].reverse().map((score) => ({ isoWeek: score.isoWeek, percent: score.averagePercent })),
      });
   }
   return summaries;
}

/** Actor-scoped summaries; inaccessible users are never queried or returned. */
export async function getAuthorizedPerformanceSummaries(actor: UserWithRole, requestedUserIds: number[]): Promise<Map<number, PerformanceSummary>> {
   if (!SCORING_ENABLED) return new Map();
   const uniqueIds = [...new Set(requestedUserIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
   if (uniqueIds.length > 2_000) throw new Error("Performance batch exceeds 2,000 users.");
   const allowed = new Set(await getPerformanceScope(actor));
   const permittedIds = uniqueIds.filter((id) => allowed.has(id) && (id === actor.id || isSuperAdmin(actor) || hasCapability(actor, "canViewPerformanceSummary")));
   return getPerformanceSummariesBatch(permittedIds);
}

/**
 * Get performance data for a team/department scope.
 * Used by: Insights, AI, Management dashboards
 */
export async function getTeamPerformance(scopeUserIds: number[]): Promise<TeamPerformanceEntry[]> {
   if (!SCORING_ENABLED) return [];
   const users = await withAutomaticRelations(await prisma.user.findMany({
      where: { id: { in: scopeUserIds }, isActive: true },
      include: { role: true, department: true },
   }));

   const entries: TeamPerformanceEntry[] = [];
   for (const user of users) {
      const performance = await getPersonalPerformance(user.id);
      const warningStatus = await computeWarningStatus(user.id, user.role?.warningPolicyApplies ?? false);
      const latestScore = performance.weeklyTrend.length > 0
         ? Math.round(performance.weeklyTrend[performance.weeklyTrend.length - 1].percent)
         : null;

      entries.push({
         userId: user.id,
         fullName: user.fullName,
         roleName: user.role?.name ?? null,
         departmentName: user.department?.name ?? null,
         currentScore: latestScore,
         warningStatus,
      });
   }

   return entries;
}

/**
 * Get performance history for a user.
 * Used by: AI, Resource 360, Insights
 */
export async function getPerformanceHistory(userId: number): Promise<PerformanceHistoryEntry[]> {
   if (!SCORING_ENABLED) return [];
   const scores = await prisma.weeklyScore.findMany({
      where: { targetUserId: userId, status: "APPROVED" },
      orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
      take: 12,
      select: { isoWeek: true, averagePercent: true, status: true, reviewPeriod: { select: { label: true } } },
   });

   return scores.reverse().map((s) => ({
      isoWeek: scorePeriodLabel(s),
      averagePercent: s.averagePercent,
      status: s.status,
   }));
}

export async function getAuthorizedPerformanceHistory(actor: UserWithRole, userId: number): Promise<PerformanceHistoryEntry[]> {
   if (!SCORING_ENABLED) return [];
   if (!(await canViewPerformanceUser(actor, userId))) return [];
   return getPerformanceHistory(userId);
}

/**
 * Get pending performance reviews for a manager.
 * Used by: Performance module (internal), AI
 */
export async function getPendingPerformanceReviews(managerId: number): Promise<number> {
   if (!SCORING_ENABLED) return 0;
   const pendingScores = await prisma.weeklyScore.count({
      where: { currentApproverId: managerId, status: "PENDING" },
   });
   return pendingScores;
}

/**
 * Get performance warnings for a scope of users.
 * Used by: AI, Insights, Management dashboards
 */
export async function getPerformanceWarnings(scopeUserIds: number[]): Promise<Map<number, WarningStatus | null>> {
   if (!SCORING_ENABLED) return new Map();
   const users = await withAutomaticRelations(await prisma.user.findMany({
      where: { id: { in: scopeUserIds }, isActive: true },
      include: { role: true },
   }));

   const result = new Map<number, WarningStatus | null>();
   for (const user of users) {
      const status = await computeWarningStatus(user.id, user.role?.warningPolicyApplies ?? false);
      result.set(user.id, status);
   }
   return result;
}
