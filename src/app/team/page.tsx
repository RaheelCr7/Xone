import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import { resolveReviewPeriod } from "@/lib/scoring";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending approval",
  APPROVED: "Approved",
  REJECTED: "Changes requested",
};

const STATUS_VARIANT: Record<string, "warning" | "success" | "danger"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
};

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error } = await searchParams;
  if (!hasCapability(user, "canViewPerformanceDetail")) {
    return <div className="p-8 text-slate-500">You do not have access to this page.</div>;
  }
  const reviewPeriod = await resolveReviewPeriod(new Date()).catch(() => null);
  if (!reviewPeriod) {
    return <div className="p-8 text-slate-500" data-testid="no-review-period">No review period is open today, so there is nothing to score yet. A Performance manager can open the next period under Review Periods.</div>;
  }

  const { rows } = await getScoringWork(user.id, reviewPeriod);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">My scoring work</h1>
      <p className="mt-1 text-sm text-slate-500">
        {reviewPeriod.label} — people whose score you own this period: the responsible Team Lead for someone on one project, the Head of Delivery for someone shared across projects.
      </p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</div>}

      <Card className="mt-6 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-5 py-3">Name</th>
              <th className="px-5 py-3">Why you score</th>
              <th className="px-5 py-3">This period</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((report) => {
              const score = report.score;
              const canScore = !score || score.status === "REJECTED";
              return (
                <tr
                  key={report.userId}
                  className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={report.fullName} size={28} />
                      <span className="font-medium text-[#16213e]">{report.fullName}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-slate-500" data-testid="scoring-reason">{report.reason}</td>
                  <td className="px-5 py-3">
                    {score ? (
                      <span className="flex items-center gap-2 text-slate-600">
                        <Badge variant={STATUS_VARIANT[score.status]}>{STATUS_LABEL[score.status]}</Badge>
                        {Math.round(score.averagePercent)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">Not yet scored</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {canScore ? (
                      <Link
                        href={`/team/${report.userId}`}
                        className="text-xs font-medium text-sky-600 hover:text-sky-800"
                      >
                        {score ? "Revise & resubmit" : "Score this period"}
                      </Link>
                    ) : (
                      <Link
                        href={`/team/${report.userId}`}
                        className="text-xs font-medium text-slate-400 hover:text-slate-600"
                      >
                        View / Edit
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-slate-400">
                  Nobody is assigned to you for scoring in this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
