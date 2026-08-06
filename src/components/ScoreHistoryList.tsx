import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { isoWeekMonthKey } from "@/lib/isoWeek";

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending approval",
  APPROVED: "Approved",
  REJECTED: "Changes requested",
};

export default async function ScoreHistoryList({
  userId,
  monthKey,
}: {
  userId: number;
  monthKey: string;
}) {
  const allScores = await prisma.weeklyScore.findMany({
    where: { targetUserId: userId },
    orderBy: { isoWeek: "desc" },
    include: {
      scoreItems: { orderBy: { order: "asc" } },
      scorer: true,
    },
  });

  const scores = allScores.filter((score) => isoWeekMonthKey(score.isoWeek) === monthKey);

  if (scores.length === 0) {
    return <p className="text-sm text-neutral-400">No weekly scores for this month.</p>;
  }

  return (
    <div className="space-y-4">
      {scores.map((score) => (
        <details key={score.id} className="rounded-lg border border-neutral-200 bg-white p-4">
          <summary className="flex cursor-pointer items-center justify-between">
            <span className="text-sm font-medium text-neutral-900">Week {score.isoWeek}</span>
            <span className="flex items-center gap-2">
              <span className="text-sm text-neutral-600">{Math.round(score.averagePercent)}%</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[score.status]}`}
              >
                {STATUS_LABEL[score.status]}
              </span>
            </span>
          </summary>

          <div className="mt-3 border-t border-neutral-100 pt-3">
            <p className="text-xs text-neutral-500">Scored by {score.scorer.fullName}</p>

            {score.status === "REJECTED" && score.rejectionNote && (
              <div className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <strong>Changes requested:</strong> {score.rejectionNote}
              </div>
            )}

            {score.comment && (
              <div className="mt-2 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
                <strong>Comment:</strong> {score.comment}
              </div>
            )}

            <ol className="mt-3 space-y-1.5">
              {score.scoreItems.map((item, index) => (
                <li key={item.id} className="flex items-center justify-between text-sm">
                  <span className="text-neutral-700">
                    <span className="mr-1 text-neutral-400">{index + 1}.</span>
                    {item.kpiText}
                  </span>
                  <span className="font-medium text-neutral-600">{RATING_LABEL[item.rating]}</span>
                </li>
              ))}
            </ol>
          </div>
        </details>
      ))}
    </div>
  );
}
