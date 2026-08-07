"use client";

import Card from "@/components/ui/Card";
import PerformersChart from "@/components/PerformersChart";

export default function AnalyticsCharts({
  teamChartItems,
  kpiRanking,
}: {
  teamChartItems: { name: string; value: number }[];
  kpiRanking: { name: string; value: number }[];
}) {
  return (
    <>
      <Card className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Average score by team</h2>
        <p className="mt-1 text-xs text-slate-400">
          Each team is a direct report of the top of the org and everyone under them.
        </p>
        <div className="mt-3">
          <PerformersChart items={teamChartItems} colorFrom="#38bdf8" colorTo="#14b8a6" />
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-sm font-semibold text-[#16213e]">Most commonly failed KPIs</h2>
        <p className="mt-1 text-xs text-slate-400">
          % of the time each KPI was rated Partial or Not met, across approved scores org-wide.
        </p>
        <div className="mt-3">
          <PerformersChart items={kpiRanking} colorFrom="#f59e0b" colorTo="#ef4444" />
        </div>
        {kpiRanking.length === 0 && (
          <p className="mt-2 text-sm text-slate-400">No recurring gaps yet — nice work.</p>
        )}
      </Card>
    </>
  );
}
