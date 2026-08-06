import { requireUser } from "@/lib/auth";
import { computeWarningStatus } from "@/lib/warnings";
import { currentMonthKey } from "@/lib/isoWeek";
import { getPersonalPerformance } from "@/lib/dashboard";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";
import MonthPicker from "@/components/MonthPicker";
import TrendChart from "@/components/TrendChart";
import ImprovementAreas from "@/components/ImprovementAreas";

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
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-lg font-semibold text-neutral-900">My scorecard</h1>
        <p className="mt-4 text-sm text-neutral-500">
          {user.role
            ? `${user.role.name} sits at the top of the org and isn't scored by anyone.`
            : "Super Admin isn't part of the scored org hierarchy."}
        </p>
      </div>
    );
  }

  const warningStatus = await computeWarningStatus(user.id, user.role.warningPolicyApplies);
  const { weeklyTrend, improvementAreas } = await getPersonalPerformance(user.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold text-neutral-900">My scorecard</h1>
        <WarningBadge status={warningStatus} />
      </div>
      <p className="mt-1 text-sm text-neutral-500">{user.fullName}</p>

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Your score over time</h2>
        <div className="mt-3">
          <TrendChart data={weeklyTrend} />
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Improvement areas</h2>
        <p className="mt-1 text-xs text-neutral-500">
          KPIs most often rated Partial or Not met across your approved scores.
        </p>
        <div className="mt-3">
          <ImprovementAreas areas={improvementAreas} />
        </div>
      </div>

      <div className="mt-6">
        <MonthPicker basePath="/me" monthKey={monthKey} />
      </div>

      <div className="mt-4">
        <ScoreHistoryList userId={user.id} monthKey={monthKey} />
      </div>
    </div>
  );
}
