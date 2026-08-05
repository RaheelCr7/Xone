import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { approveScoreAction, requestChangesAction } from "./actions";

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
      scoreItems: { orderBy: { order: "asc" } },
    },
  });

  if (!score) redirect("/approvals");
  if (score.status !== "PENDING" || score.currentApproverId !== user.id) {
    redirect(`/approvals?error=${encodeURIComponent("This score is no longer awaiting your approval.")}`);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">
        {score.targetUser.fullName} — Week {score.isoWeek}
      </h1>
      <p className="mt-1 text-sm text-neutral-500">
        Scored by {score.scorer.fullName} · Average {Math.round(score.averagePercent)}%
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      {score.comment && (
        <div className="mt-4 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
          <strong>Comment:</strong> {score.comment}
        </div>
      )}

      <ol className="mt-6 space-y-2">
        {score.scoreItems.map((item, index) => (
          <li
            key={item.id}
            className="flex items-center justify-between rounded-lg border border-neutral-200 bg-white p-3 text-sm"
          >
            <span>
              <span className="mr-1 text-neutral-400">{index + 1}.</span>
              {item.kpiText}
            </span>
            <span className="font-medium text-neutral-700">{RATING_LABEL[item.rating]}</span>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex items-start gap-6">
        <form action={approveScoreAction}>
          <input type="hidden" name="scoreId" value={score.id} />
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Approve
          </button>
        </form>

        <form action={requestChangesAction} className="flex-1 space-y-2">
          <input type="hidden" name="scoreId" value={score.id} />
          <textarea
            name="note"
            rows={2}
            placeholder="Explain what needs to change…"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            Request changes
          </button>
        </form>
      </div>
    </div>
  );
}
