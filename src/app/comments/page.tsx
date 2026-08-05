import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function CommentsPage() {
  await requireUser();

  const scoresWithComments = await prisma.weeklyScore.findMany({
    where: { comment: { not: null } },
    orderBy: { submittedAt: "desc" },
    include: { targetUser: true, scorer: true },
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">All comments</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Every comment attached to a weekly score, visible org-wide.
      </p>

      <div className="mt-6 space-y-3">
        {scoresWithComments.map((score) => (
          <div key={score.id} className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs text-neutral-500">
              <span>
                {score.scorer.fullName} on {score.targetUser.fullName} — Week {score.isoWeek}
              </span>
              <span>{score.submittedAt.toLocaleDateString()}</span>
            </div>
            <p className="mt-2 text-sm text-neutral-800">{score.comment}</p>
          </div>
        ))}
        {scoresWithComments.length === 0 && (
          <p className="text-sm text-neutral-400">No comments yet.</p>
        )}
      </div>
    </div>
  );
}
