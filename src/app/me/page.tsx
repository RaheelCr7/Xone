import { requireUser } from "@/lib/auth";
import { computeWarningStatus } from "@/lib/warnings";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";

export default async function MyScorecardPage() {
  const user = await requireUser();

  if (user.role === "DELIVERY_HEAD") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-lg font-semibold text-neutral-900">My scorecard</h1>
        <p className="mt-4 text-sm text-neutral-500">
          Delivery Head sits at the top of the org and isn&apos;t scored by anyone.
        </p>
      </div>
    );
  }

  const warningStatus = await computeWarningStatus(user.id, user.role);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold text-neutral-900">My scorecard</h1>
        <WarningBadge status={warningStatus} />
      </div>
      <p className="mt-1 text-sm text-neutral-500">{user.fullName}</p>

      <div className="mt-6">
        <ScoreHistoryList userId={user.id} />
      </div>
    </div>
  );
}
