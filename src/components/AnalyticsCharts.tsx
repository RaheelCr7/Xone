"use client";

import dynamic from "next/dynamic";
import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";

const TrendChart = dynamic(() => import("@/components/TrendChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full" />,
});
const DonutChart = dynamic(() => import("@/components/DonutChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full" />,
});

export default function AnalyticsCharts({
  weeklyTrend,
  ratingDistribution,
}: {
  weeklyTrend: { isoWeek: string; percent: number }[];
  ratingDistribution: { name: string; value: number; color: string }[];
}) {
  const totalRatings = ratingDistribution.reduce((sum, d) => sum + d.value, 0);

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <h2 className="text-sm font-semibold text-[#16213e]">Org-wide average score over time</h2>
        <p className="mt-1 text-xs text-slate-400">Average of all approved weekly scores, org-wide.</p>
        <div className="mt-3">
          <TrendChart data={weeklyTrend} color="#0ea5e9" />
        </div>
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-[#16213e]">Rating breakdown</h2>
        <p className="mt-1 text-xs text-slate-400">Every KPI rating across approved scores.</p>
        <div className="mt-4">
          <DonutChart
            items={ratingDistribution}
            centerValue={totalRatings > 0 ? String(totalRatings) : undefined}
            centerLabel="ratings"
          />
        </div>
      </Card>
    </div>
  );
}
