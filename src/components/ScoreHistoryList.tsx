import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { monthBounds, scorePeriodLabel, sortScoresByPeriodStart, weeksOverlappingMonth } from "@/lib/reviewPeriodDisplay";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { raiseConcernAction } from "@/app/concerns/actions";
import { acknowledgeScoreAction } from "@/app/me/actions";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";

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
  canRaiseConcern = false,
}: {
  userId: number;
  monthKey: string;
  canRaiseConcern?: boolean;
}) {
  const { start, next } = monthBounds(monthKey);
  const scores = await prisma.weeklyScore.findMany({
    where: {
      targetUserId: userId,
      OR: [
        { reviewPeriod: { startDate: { lt: next }, endDate: { gt: start } } },
        { reviewPeriodId: null, isoWeek: { in: weeksOverlappingMonth(start, next) } },
      ],
    },
    orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
    take: 50,
    include: {
      reviewPeriod: { select: { label: true, startDate: true } },
      scoreItems: { orderBy: { order: "asc" } },
      scorer: true,
      concerns: canRaiseConcern ? { orderBy: { createdAt: "desc" }, take: 1 } : false,
    },
  });

  if (scores.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-400">No reviews for this month.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {sortScoresByPeriodStart(scores).map((score) => (
        <Card key={score.id} className="p-0">
          <details>
            <summary className="flex cursor-pointer items-center justify-between p-5">
              <span className="text-sm font-semibold text-[#16213e]">{scorePeriodLabel(score)}</span>
              <span className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-600">
                  {Math.round(score.averagePercent)}%
                </span>
                <Badge variant={STATUS_VARIANT[score.status]}>{STATUS_LABEL[score.status]}</Badge>
              </span>
            </summary>

            <div className="border-t border-slate-100 px-5 pb-5 pt-3">
              <p className="text-xs text-slate-400" data-testid="score-owner">
                Scored by {score.scorer.fullName} · {describeOwnership({ ownerType: score.scoringOwnerType, resourceState: score.scoringResourceState, projectName: score.scoringProjectName, projectCount: score.scoringProjectCount })}
              </p>
              {score.lastOverriddenAt && (
                <p className="mt-1 text-xs font-medium text-amber-700" data-testid="score-overridden">
                  Adjusted by Management on {score.lastOverriddenAt.toLocaleDateString()}: {score.lastOverrideReason}
                </p>
              )}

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

              {canRaiseConcern && score.status === "APPROVED" && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {score.acknowledgedAt ? (
                    <p className="text-xs text-slate-400">
                      Acknowledged on {score.acknowledgedAt.toLocaleDateString()}.
                    </p>
                  ) : (
                    <form action={acknowledgeScoreAction} className="space-y-2">
                      <input type="hidden" name="weeklyScoreId" value={score.id} />
                      <textarea name="employeeComment" rows={2} placeholder="Optional acknowledgement comment" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                      <Button type="submit" variant="secondary" className="text-xs">
                        Acknowledge this score
                      </Button>
                    </form>
                  )}
                </div>
              )}

              {canRaiseConcern && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {score.concerns?.[0] ? (
                    <p className="text-xs text-slate-400">
                      {score.concerns[0].status === "OPEN"
                        ? "You've raised a request about this score — it's awaiting a response."
                        : "You raised a request about this score — it's been resolved. See Requests for details."}
                    </p>
                  ) : (
                    <details>
                      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
                        Raise a request
                      </summary>
                      <form
                        action={raiseConcernAction}
                        className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3"
                      >
                        <input type="hidden" name="weeklyScoreId" value={score.id} />
                        <textarea
                          name="note"
                          rows={2}
                          required
                          placeholder="Explain what you'd like reviewed…"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        />
                        <Button type="submit" variant="secondary" className="text-xs">
                          Submit request
                        </Button>
                      </form>
                    </details>
                  )}
                </div>
              )}
            </div>
          </details>
        </Card>
      ))}
    </div>
  );
}
