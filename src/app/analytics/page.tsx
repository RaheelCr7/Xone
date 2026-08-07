import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllDescendants } from "@/lib/hierarchy";
import AnalyticsCharts from "@/components/AnalyticsCharts";

export default async function AnalyticsPage() {
  const user = await requireUser();
  const isTopOfHierarchy = user.role?.isTopOfHierarchy ?? false;
  if (!user.isAdmin && !isTopOfHierarchy) redirect("/me");

  const topOfHierarchyUsers = await prisma.user.findMany({
    where: { isActive: true, role: { isTopOfHierarchy: true } },
    select: { id: true },
  });

  const teamRoots = await prisma.user.findMany({
    where: { isActive: true, reportsToId: { in: topOfHierarchyUsers.map((u) => u.id) } },
    select: { id: true, fullName: true },
    orderBy: { fullName: "asc" },
  });

  const teams = await Promise.all(
    teamRoots.map(async (root) => {
      const descendants = await getAllDescendants(root.id);
      const memberIds = [root.id, ...descendants.map((d) => d.id)];
      const scores = await prisma.weeklyScore.findMany({
        where: { targetUserId: { in: memberIds }, status: "APPROVED" },
        select: { averagePercent: true },
      });
      const avg =
        scores.length > 0
          ? scores.reduce((sum, s) => sum + s.averagePercent, 0) / scores.length
          : null;
      return { name: root.fullName, value: avg, memberCount: memberIds.length, scoreCount: scores.length };
    }),
  );

  const teamChartItems = teams
    .filter((t) => t.value !== null)
    .map((t) => ({ name: t.name, value: Math.round(t.value as number) }));

  const scoreItems = await prisma.scoreItem.findMany({
    where: { weeklyScore: { status: "APPROVED" } },
    select: { kpiText: true, rating: true },
  });

  const kpiStats = new Map<string, { total: number; notMet: number }>();
  for (const item of scoreItems) {
    const stats = kpiStats.get(item.kpiText) ?? { total: 0, notMet: 0 };
    stats.total += 1;
    if (item.rating !== "MET") stats.notMet += 1;
    kpiStats.set(item.kpiText, stats);
  }

  const kpiRanking = Array.from(kpiStats.entries())
    .map(([kpiText, stats]) => ({
      name: kpiText.length > 60 ? `${kpiText.slice(0, 57)}...` : kpiText,
      value: Math.round((stats.notMet / stats.total) * 100),
      total: stats.total,
    }))
    .filter((k) => k.value > 0)
    .sort((a, b) => b.value - a.value || b.total - a.total)
    .slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Analytics</h1>
      <p className="mt-1 text-sm text-slate-500">
        Org-wide patterns across teams and KPIs, based on approved scores.
      </p>

      <AnalyticsCharts teamChartItems={teamChartItems} kpiRanking={kpiRanking} />
    </div>
  );
}
