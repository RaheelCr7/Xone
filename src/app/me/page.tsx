import { requireUser } from "@/lib/auth";
import { computeWarningStatus } from "@/lib/warnings";
import { currentMonthKey } from "@/lib/isoWeek";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";
import MonthPicker from "@/components/MonthPicker";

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

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold text-neutral-900">My scorecard</h1>
        <WarningBadge status={warningStatus} />
      </div>
      <p className="mt-1 text-sm text-neutral-500">{user.fullName}</p>

      <div className="mt-6">
        <MonthPicker basePath="/me" monthKey={monthKey} />
      </div>

      <div className="mt-4">
        <ScoreHistoryList userId={user.id} monthKey={monthKey} />
      </div>
    </div>
  );
}
