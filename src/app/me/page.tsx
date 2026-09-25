import dynamic from "next/dynamic";
import { requireUser } from "@/lib/auth";
import { computeWarningStatus } from "@/lib/warnings";
import { currentMonthKey } from "@/lib/isoWeek";
import { getPersonalPerformance } from "@/lib/dashboard";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";
import MonthPicker from "@/components/MonthPicker";
import ImprovementAreas from "@/components/ImprovementAreas";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import Skeleton from "@/components/ui/Skeleton";

const TrendChart = dynamic(() => import("@/components/TrendChart"), {
  loading: () => <Skeleton className="h-48 w-full" />,
});

export default async function MyScorecardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  const { month } = await searchParams;
  const monthKey = month ?? currentMonthKey();

  if (!user.role || user.role.isTopOfHierarchy) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <h1 className="text-3xl font-bold text-[#16213e]">My scorecard</h1>
        <Card className="mt-4">
          <p className="text-sm text-slate-500">
            {user.role
              ? `${user.role.name} sits at the top of the org and isn't scored by anyone.`
              : "Super Admin isn't part of the scored org hierarchy."}
          </p>
        </Card>
      </div>
    );
  }

  const warningStatus = await computeWarningStatus(user.id, user.role.warningPolicyApplies);
  const { weeklyTrend, improvementAreas } = await getPersonalPerformance(user.id);

  const latest = weeklyTrend.length > 0 ? weeklyTrend[weeklyTrend.length - 1] : null;
  const previous = weeklyTrend.length > 1 ? weeklyTrend[weeklyTrend.length - 2] : null;
  const delta = latest && previous ? Math.round(latest.percent - previous.percent) : null;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">My scorecard</h1>
      <p className="mt-1 text-sm text-slate-500">{user.fullName}</p>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          dark
          label="Latest score"
          value={latest ? `${Math.round(latest.percent)}%` : "—"}
          delta={delta != null ? `${delta >= 0 ? "+" : ""}${delta}%` : undefined}
          caption={delta != null ? "vs previous week" : "No trend yet"}
        />
        <Card className="flex flex-col justify-center">
          <p className="text-sm font-medium text-slate-500">Status</p>
          <div className="mt-2">
            <WarningBadge status={warningStatus} />
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <h2 className="text-sm font-semibold text-[#16213e]">Your score over time</h2>
        <div className="mt-3">
          <TrendChart data={weeklyTrend} />
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-sm font-semibold text-[#16213e]">Improvement areas</h2>
        <p className="mt-1 text-xs text-slate-400">
          KPIs most often rated Partial or Not met across your approved scores.
        </p>
        <div className="mt-3">
          <ImprovementAreas areas={improvementAreas} />
        </div>
      </Card>

      <div className="mt-6">
        <MonthPicker basePath="/me" monthKey={monthKey} />
      </div>

      <div className="mt-4">
        <ScoreHistoryList userId={user.id} monthKey={monthKey} canRaiseConcern />
      </div>
    </div>
  );
}
