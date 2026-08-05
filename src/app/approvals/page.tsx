import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function ApprovalsPage() {
  const user = await requireUser();

  const pending = await prisma.weeklyScore.findMany({
    where: { currentApproverId: user.id, status: "PENDING" },
    include: { targetUser: true, scorer: true },
    orderBy: { submittedAt: "asc" },
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Approvals</h1>
      <p className="mt-1 text-sm text-neutral-500">Scores awaiting your sign-off.</p>

      <div className="mt-6 space-y-3">
        {pending.map((score) => (
          <Link
            key={score.id}
            href={`/approvals/${score.id}`}
            className="block rounded-lg border border-neutral-200 bg-white p-4 hover:border-neutral-300"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-neutral-900">
                  {score.targetUser.fullName} — Week {score.isoWeek}
                </p>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Scored by {score.scorer.fullName}
                </p>
              </div>
              <span className="text-sm font-medium text-neutral-700">
                {Math.round(score.averagePercent)}%
              </span>
            </div>
          </Link>
        ))}
        {pending.length === 0 && (
          <p className="text-sm text-neutral-400">Nothing pending your approval.</p>
        )}
      </div>
    </div>
  );
}
