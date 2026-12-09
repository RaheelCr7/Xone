import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPerformanceScope } from "@/lib/authorization";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getTeamDashboardData, type DashboardScoreRow } from "@/lib/dashboard";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import RankedBarList from "@/components/RankedBarList";
import AnalyticsCharts from "@/components/AnalyticsCharts";

const TREND_WEEK_LIMIT = 12;

function truncate(text: string, max = 56): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export default async function AnalyticsPage() {
  const user = await requireUser();
  if (!isSuperAdmin(user) && !hasCapability(user, "canViewPerformanceSummary")) redirect("/home");

  const scopeIds = await getPerformanceScope(user);
  const { people, scores } = await getTeamDashboardData(scopeIds);

  const byWeek = new Map<string, { sum: number; count: number; label: string; start: Date }>();
  for (const s of scores) {
    const bucket = byWeek.get(s.periodKey) ?? { sum: 0, count: 0, label: s.isoWeek, start: s.periodStart };
    bucket.sum += s.averagePercent;
    bucket.count += 1;
    byWeek.set(s.periodKey, bucket);
  }
  const weeklyTrend = Array.from(byWeek.entries())
    .map(([, { sum, count, label, start }]) => ({ isoWeek: label, percent: sum / count, start }))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .slice(-TREND_WEEK_LIMIT);

  const latestOrgAverage = weeklyTrend.length > 0 ? weeklyTrend[weeklyTrend.length - 1].percent : null;
  const previousOrgAverage = weeklyTrend.length > 1 ? weeklyTrend[weeklyTrend.length - 2].percent : null;
  const orgDelta =
    latestOrgAverage != null && previousOrgAverage != null
      ? Math.round(latestOrgAverage - previousOrgAverage)
      : null;

  const policyApplicable = people.filter((p) => p.warningStatus != null && p.warningStatus !== "NO_DATA");
  const onTrackCount = policyApplicable.filter((p) => p.warningStatus === "ON_TRACK").length;
  const needsAttentionCount = policyApplicable.filter(
    (p) => p.warningStatus === "CAUTION" || p.warningStatus === "REVIEW_TRIGGERED",
  ).length;

  const latestByPerson = new Map<number, DashboardScoreRow>();
  for (const s of scores) {
    const current = latestByPerson.get(s.targetUserId);
    if (!current || s.periodStart > current.periodStart) latestByPerson.set(s.targetUserId, s);
  }
  const topPerformers = people
    .map((p) => ({ person: p, score: latestByPerson.get(p.id) }))
    .filter((row): row is { person: (typeof people)[number]; score: DashboardScoreRow } =>
      Boolean(row.score),
    )
    .sort((a, b) => b.score.averagePercent - a.score.averagePercent)
    .slice(0, 8)
    .map((row) => ({ name: row.person.fullName, value: Math.round(row.score.averagePercent) }));

  const [topOfHierarchyUsers, openRequestsCount, totalApprovedScores] = await Promise.all([
    withAutomaticRelations(prisma.user.findMany({ where: { isActive: true, role: { isTopOfHierarchy: true } }, select: { id: true } })),
    prisma.concern.count({ where: { status: "OPEN" } }),
    prisma.weeklyScore.count({ where: { status: "APPROVED", targetUserId: { in: scopeIds } } }),
  ]);

  const teamRoots = await withAutomaticRelations(await prisma.user.findMany({
    where: { id: { in: scopeIds }, isActive: true, reportsToId: { in: topOfHierarchyUsers.map((u) => u.id) } },
    select: userRef,
    orderBy: { fullName: "asc" },
  }));

  const childrenByManager = new Map<number, number[]>();
  for (const person of people) {
    if (person.reportsToId === null) continue;
    const children = childrenByManager.get(person.reportsToId) ?? [];
    children.push(person.id);
    childrenByManager.set(person.reportsToId, children);
  }
  const scoresByPerson = new Map<number, number[]>();
  for (const score of scores) {
    const personScores = scoresByPerson.get(score.targetUserId) ?? [];
    personScores.push(score.averagePercent);
    scoresByPerson.set(score.targetUserId, personScores);
  }
  const teams = teamRoots.map((root) => {
      const visited = new Set<number>();
      const pending = [root.id];
      while (pending.length > 0) {
        const personId = pending.pop()!;
        if (visited.has(personId)) continue;
        visited.add(personId);
        pending.push(...(childrenByManager.get(personId) ?? []));
      }
      const teamScores = [...visited].flatMap((id) => scoresByPerson.get(id) ?? []);
      const avg =
        teamScores.length > 0
          ? teamScores.reduce((sum, score) => sum + score, 0) / teamScores.length
          : null;
      return { name: root.fullName, value: avg };
    });
  const teamChartItems = teams
    .filter((t) => t.value !== null)
    .map((t) => ({ name: t.name, value: Math.round(t.value as number) }));

  const kpiCutoff = new Date();
  kpiCutoff.setFullYear(kpiCutoff.getFullYear() - 1);
  const scoreItems = await prisma.scoreItem.findMany({
    where: { weeklyScore: { status: "APPROVED", targetUserId: { in: scopeIds }, submittedAt: { gte: kpiCutoff } } },
    select: { kpiText: true, rating: true },
  });

  const kpiStats = new Map<string, { total: number; met: number; notMet: number }>();
  let metCount = 0;
  let partialCount = 0;
  let notMetCount = 0;
  for (const item of scoreItems) {
    const stats = kpiStats.get(item.kpiText) ?? { total: 0, met: 0, notMet: 0 };
    stats.total += 1;
    if (item.rating === "MET") {
      stats.met += 1;
      metCount += 1;
    } else {
      stats.notMet += 1;
      if (item.rating === "PARTIAL") partialCount += 1;
      else notMetCount += 1;
    }
    kpiStats.set(item.kpiText, stats);
  }

  const ratingDistribution = [
    { name: "Met", value: metCount, color: "#14b8a6" },
    { name: "Partial", value: partialCount, color: "#f59e0b" },
    { name: "Not met", value: notMetCount, color: "#f43f5e" },
  ].filter((d) => d.value > 0);

  const kpiRanking = Array.from(kpiStats.entries())
    .map(([kpiText, stats]) => ({
      name: truncate(kpiText),
      value: Math.round((stats.notMet / stats.total) * 100),
      caption: `${stats.total} rated`,
      total: stats.total,
    }))
    .filter((k) => k.value > 0)
    .sort((a, b) => b.value - a.value || b.total - a.total)
    .slice(0, 8);

  const bestKpis = Array.from(kpiStats.entries())
    .map(([kpiText, stats]) => ({
      name: truncate(kpiText),
      value: Math.round((stats.met / stats.total) * 100),
      caption: `${stats.total} rated`,
      total: stats.total,
    }))
    .filter((k) => k.value > 0)
    .sort((a, b) => b.value - a.value || b.total - a.total)
    .slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Analytics</h1>
      <p className="mt-1 text-sm text-slate-500">
        Org-wide patterns across teams, people, and KPIs, based on approved scores.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard
          dark
          label="Org average"
          value={latestOrgAverage != null ? `${Math.round(latestOrgAverage)}%` : "—"}
          delta={orgDelta != null ? `${orgDelta >= 0 ? "+" : ""}${orgDelta}%` : undefined}
          caption={orgDelta != null ? "vs previous week" : undefined}
        />
        <StatCard
          tint="green"
          label="On track"
          value={`${onTrackCount}/${policyApplicable.length}`}
          caption="of scored people"
        />
        <StatCard
          tint="red"
          label="Needs attention"
          value={needsAttentionCount}
          deltaVariant={needsAttentionCount > 0 ? "danger" : "success"}
          delta={needsAttentionCount > 0 ? "Review soon" : "All clear"}
        />
        <StatCard tint="purple" label="Open requests" value={openRequestsCount} caption="awaiting review" />
        <StatCard tint="blue" label="Scores recorded" value={totalApprovedScores} caption="approved, all-time" />
      </div>

      <AnalyticsCharts weeklyTrend={weeklyTrend} ratingDistribution={ratingDistribution} />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold text-ink">Average score by team</h2>
          <p className="mt-1 text-xs text-slate-400">
            Each team is a direct report of the top of the org and everyone under them.
          </p>
          <div className="mt-4">
            <RankedBarList items={teamChartItems} colorFrom="#38bdf8" colorTo="#14b8a6" />
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-ink">Top individual performers</h2>
          <p className="mt-1 text-xs text-slate-400">Highest most-recent approved score, org-wide.</p>
          <div className="mt-4">
            <RankedBarList items={topPerformers} colorFrom="#4ade80" colorTo="#16a34a" />
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-ink">Best performing KPIs</h2>
          <p className="mt-1 text-xs text-slate-400">% rated Met, across approved scores org-wide.</p>
          <div className="mt-4">
            <RankedBarList items={bestKpis} colorFrom="#34d399" colorTo="#059669" />
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-ink">Most commonly failed KPIs</h2>
          <p className="mt-1 text-xs text-slate-400">
            % rated Partial or Not met, across approved scores org-wide.
          </p>
          <div className="mt-4">
            <RankedBarList items={kpiRanking} colorFrom="#f59e0b" colorTo="#ef4444" />
          </div>
          {kpiRanking.length === 0 && (
            <p className="mt-2 text-sm text-slate-400">No recurring gaps yet — nice work.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
