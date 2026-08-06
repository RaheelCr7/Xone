import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { isoWeekMonthKey } from "@/lib/isoWeek";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const STATUS_VARIANT: Record<string, "warning" | "success" | "danger"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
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
    return (
      <Card>
        <p className="text-sm text-slate-400">No weekly scores for this month.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {scores.map((score) => (
        <Card key={score.id} className="p-0">
          <details>
            <summary className="flex cursor-pointer items-center justify-between p-5">
              <span className="text-sm font-semibold text-[#16213e]">Week {score.isoWeek}</span>
              <span className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-600">
                  {Math.round(score.averagePercent)}%
                </span>
                <Badge variant={STATUS_VARIANT[score.status]}>{STATUS_LABEL[score.status]}</Badge>
              </span>
            </summary>

            <div className="border-t border-slate-100 px-5 pb-5 pt-3">
              <p className="text-xs text-slate-400">Scored by {score.scorer.fullName}</p>

              {score.status === "REJECTED" && score.rejectionNote && (
                <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <strong>Changes requested:</strong> {score.rejectionNote}
                </div>
              )}

              {score.comment && (
                <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <strong>Comment:</strong> {score.comment}
                </div>
              )}

              <ol className="mt-3 space-y-1.5">
                {score.scoreItems.map((item, index) => (
                  <li key={item.id} className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">
                      <span className="mr-1 text-slate-400">{index + 1}.</span>
                      {item.kpiText}
                    </span>
                    <span className="font-medium text-slate-600">{RATING_LABEL[item.rating]}</span>
                  </li>
                ))}
              </ol>
            </div>
          </details>
        </Card>
      ))}
    </div>
  );
}
