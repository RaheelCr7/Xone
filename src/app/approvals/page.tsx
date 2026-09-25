import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";

export default async function ApprovalsPage() {
  const user = await requireUser();

  const pending = await prisma.weeklyScore.findMany({
    where: { currentApproverId: user.id, status: "PENDING" },
    include: { targetUser: true, scorer: true, reviewPeriod: { select: { label: true } } },
    orderBy: { submittedAt: "asc" },
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Approvals</h1>
      <p className="mt-1 text-sm text-slate-500">Scores awaiting your sign-off.</p>

      <div className="mt-6 space-y-3">
        {pending.map((score) => (
          <Link key={score.id} href={`/approvals/${score.id}`} className="block">
            <Card interactive>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar name={score.targetUser.fullName} imageUrl={avatarUrl(score.targetUser)} />
                  <div>
                    <p className="text-sm font-semibold text-[#16213e]">
                      {score.targetUser.fullName} — {scorePeriodLabel(score)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">Scored by {score.scorer.fullName}</p>
                  </div>
                </div>
                <span className="text-sm font-bold text-[#16213e]">
                  {Math.round(score.averagePercent)}%
                </span>
              </div>
            </Card>
          </Link>
        ))}
        {pending.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">Nothing pending your approval.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
