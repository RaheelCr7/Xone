import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { approveScoreAction, requestChangesAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";

export default async function ApprovalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ scoreId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { scoreId: scoreIdParam } = await params;
  const { error } = await searchParams;
  const scoreId = Number(scoreIdParam);

  const score = await prisma.weeklyScore.findUnique({
    where: { id: scoreId },
    include: {
      targetUser: true,
      scorer: true,
      reviewPeriod: { select: { label: true } },
      scoreItems: { orderBy: { order: "asc" } },
    },
  });

  if (!score) redirect("/approvals");
  if (score.status !== "PENDING" || score.currentApproverId !== user.id) {
    redirect(`/approvals?error=${encodeURIComponent("This score is no longer awaiting your approval.")}`);
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex items-center gap-3">
        <Avatar name={score.targetUser.fullName} size={40} imageUrl={avatarUrl(score.targetUser)} />
        <div>
          <h1 className="text-2xl font-bold text-[#16213e]">
            {score.targetUser.fullName} — {scorePeriodLabel(score)}
          </h1>
          <p className="text-sm text-slate-500">
            Scored by {score.scorer.fullName} ({describeOwnership({ ownerType: score.scoringOwnerType, resourceState: score.scoringResourceState, projectName: score.scoringProjectName, projectCount: score.scoringProjectCount })}) · Average {Math.round(score.averagePercent)}%
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {score.comment && (
        <div className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          <strong>Comment:</strong> {score.comment}
        </div>
      )}

      <div className="mt-6 space-y-2">
        {score.scoreItems.map((item, index) => (
          <Card key={item.id} className="flex items-center justify-between text-sm">
            <span className="text-slate-700">
              <span className="mr-1 text-slate-400">{index + 1}.</span>
              {item.kpiText}
            </span>
            <span className="font-medium text-[#16213e]">{RATING_LABEL[item.rating]}</span>
          </Card>
        ))}
      </div>

      <div className="mt-6 flex items-start gap-6">
        <form action={approveScoreAction}>
          <input type="hidden" name="scoreId" value={score.id} />
          <Button type="submit">Approve</Button>
        </form>

        <form action={requestChangesAction} className="flex-1 space-y-2">
          <input type="hidden" name="scoreId" value={score.id} />
          <textarea
            name="note"
            rows={2}
            placeholder="Explain what needs to change…"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <Button type="submit" variant="danger">
            Request changes
          </Button>
        </form>
      </div>
    </div>
  );
}
