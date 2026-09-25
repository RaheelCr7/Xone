import "server-only";
import { prisma } from "@/lib/prisma";
import { computeWarningStatuses, type WarningStatus } from "@/lib/warnings";
import { avatarUrl } from "@/lib/avatarUrl";
import { Prisma } from "@/generated/prisma/client";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";

export interface DashboardPerson {
  id: number;
  fullName: string;
  roleName: string | null;
  departmentName: string | null;
  reportsToId: number | null;
  warningStatus: WarningStatus | null;
  imageUrl?: string;
}

export interface DashboardScoreRow {
  targetUserId: number;
  isoWeek: string;
  averagePercent: number;
  periodKey: string;
  periodStart: Date;
}

export interface TeamDashboardData {
  people: DashboardPerson[];
  scores: DashboardScoreRow[];
}

/**
 * Raw people + recent approved-score rows for everyone in scope. The
 * Dashboard filters by manager client-side, so each person's latest 12
 * reviews are loaded in one bounded database query.
 */
export async function getTeamDashboardData(scopeUserIds: number[]): Promise<TeamDashboardData> {
  const users = await prisma.user.findMany({
    where: { id: { in: scopeUserIds }, isActive: true },
    include: { role: true, department: true },
    orderBy: { fullName: "asc" },
  });

  const warningStatuses = await computeWarningStatuses(
    users.map((u) => ({ id: u.id, warningPolicyApplies: u.role?.warningPolicyApplies ?? false })),
  );

  const scores = scopeUserIds.length === 0 ? [] : await prisma.$queryRaw<DashboardScoreRow[]>(Prisma.sql`
    SELECT targetUserId, isoWeek, averagePercent, periodKey, periodStart FROM (
      SELECT ws.targetUserId, COALESCE(rp.label, ws.isoWeek) AS isoWeek, ws.averagePercent,
             COALESCE(CAST(ws.reviewPeriodId AS CHAR), CONCAT('legacy:', ws.isoWeek)) AS periodKey,
             COALESCE(rp.startDate, ws.submittedAt) AS periodStart,
             ROW_NUMBER() OVER (PARTITION BY ws.targetUserId ORDER BY COALESCE(rp.startDate, ws.submittedAt) DESC, ws.id DESC) AS score_rank
      FROM WeeklyScore ws LEFT JOIN ReviewPeriod rp ON rp.id = ws.reviewPeriodId
      WHERE ws.status = 'APPROVED' AND ws.targetUserId IN (${Prisma.join(scopeUserIds)})
    ) ranked WHERE score_rank <= 12
    ORDER BY periodStart ASC
  `);

  const people: DashboardPerson[] = users.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    roleName: u.role?.name ?? null,
    departmentName: u.department?.name ?? null,
    reportsToId: u.reportsToId,
    warningStatus: warningStatuses.get(u.id) ?? null,
    imageUrl: avatarUrl(u),
  }));

  return { people, scores };
}

export interface WeeklyTrendPoint {
  isoWeek: string;
  percent: number;
}

export interface ImprovementArea {
  kpiText: string;
  occurrences: number;
  needsImprovementPercent: number;
}

export interface PersonalPerformance {
  weeklyTrend: WeeklyTrendPoint[];
  improvementAreas: ImprovementArea[];
}

const TREND_WEEK_LIMIT = 12;

export async function getPersonalPerformance(userId: number): Promise<PersonalPerformance> {
  const approvedScores = await prisma.weeklyScore.findMany({
    where: { targetUserId: userId, status: "APPROVED" },
    orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
    take: TREND_WEEK_LIMIT,
    include: { scoreItems: true, reviewPeriod: { select: { label: true } } },
  });

  const weeklyTrend: WeeklyTrendPoint[] = [...approvedScores].reverse()
    .map((s) => ({ isoWeek: scorePeriodLabel(s), percent: s.averagePercent }));

  const kpiStats = new Map<string, { total: number; notFullyMet: number }>();
  for (const score of approvedScores) {
    for (const item of score.scoreItems) {
      const stats = kpiStats.get(item.kpiText) ?? { total: 0, notFullyMet: 0 };
      stats.total += 1;
      if (item.rating !== "MET") stats.notFullyMet += 1;
      kpiStats.set(item.kpiText, stats);
    }
  }

  const improvementAreas: ImprovementArea[] = Array.from(kpiStats.entries())
    .map(([kpiText, stats]) => ({
      kpiText,
      occurrences: stats.total,
      needsImprovementPercent: Math.round((stats.notFullyMet / stats.total) * 100),
    }))
    .filter((area) => area.needsImprovementPercent > 0)
    .sort((a, b) => b.needsImprovementPercent - a.needsImprovementPercent || b.occurrences - a.occurrences)
    .slice(0, 5);

  return { weeklyTrend, improvementAreas };
}
