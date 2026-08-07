import "server-only";
import { prisma } from "@/lib/prisma";
import { computeWarningStatuses, type WarningStatus } from "@/lib/warnings";
import { avatarUrl } from "@/lib/avatarUrl";

export interface DashboardPerson {
  id: number;
  fullName: string;
  roleName: string | null;
  designationName: string | null;
  reportsToId: number | null;
  warningStatus: WarningStatus | null;
  imageUrl?: string;
}

export interface DashboardScoreRow {
  targetUserId: number;
  isoWeek: string;
  averagePercent: number;
}

export interface TeamDashboardData {
  people: DashboardPerson[];
  scores: DashboardScoreRow[];
}

/**
 * Raw people + approved-score rows for everyone in scope. Deliberately
 * unaggregated — the Dashboard filters by manager entirely client-side
 * (no reload per filter change), so the client needs the full scoped
 * dataset to recompute trends/rankings against a subtree on the fly.
 */
export async function getTeamDashboardData(scopeUserIds: number[]): Promise<TeamDashboardData> {
  const users = await prisma.user.findMany({
    where: { id: { in: scopeUserIds }, isActive: true },
    include: { role: true, designation: true },
    orderBy: { fullName: "asc" },
  });

  const warningStatuses = await computeWarningStatuses(
    users.map((u) => ({ id: u.id, warningPolicyApplies: u.role?.warningPolicyApplies ?? false })),
  );

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: scopeUserIds }, status: "APPROVED" },
    select: { targetUserId: true, isoWeek: true, averagePercent: true },
    orderBy: { isoWeek: "asc" },
  });

  const people: DashboardPerson[] = users.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    roleName: u.role?.name ?? null,
    designationName: u.designation?.name ?? null,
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
    orderBy: { isoWeek: "asc" },
    include: { scoreItems: true },
  });

  const weeklyTrend: WeeklyTrendPoint[] = approvedScores
    .slice(-TREND_WEEK_LIMIT)
    .map((s) => ({ isoWeek: s.isoWeek, percent: s.averagePercent }));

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
