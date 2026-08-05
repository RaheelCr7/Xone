import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDirectReports } from "@/lib/hierarchy";
import { prisma } from "@/lib/prisma";
import { currentIsoWeek } from "@/lib/isoWeek";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending approval",
  APPROVED: "Approved",
  REJECTED: "Changes requested",
};

export default async function TeamPage() {
  const user = await requireUser();
  const reports = await getDirectReports(user.id);
  const isoWeek = currentIsoWeek();

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: reports.map((r) => r.id) }, isoWeek },
  });
  const scoreByUserId = new Map(scores.map((s) => [s.targetUserId, s]));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">Score my team</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Week {isoWeek} — each person is scored once per week by their direct manager.
      </p>

      <div className="mt-6 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">This week</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => {
              const score = scoreByUserId.get(report.id);
              const canScore = !score || score.status === "REJECTED";
              return (
                <tr key={report.id} className="border-b border-neutral-100">
                  <td className="px-3 py-2 font-medium text-neutral-900">{report.fullName}</td>
                  <td className="px-3 py-2 text-neutral-600">
                    {score ? (
                      <>
                        {STATUS_LABEL[score.status]} ({Math.round(score.averagePercent)}%)
                      </>
                    ) : (
                      "Not yet scored"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {canScore ? (
                      <Link
                        href={`/team/${report.id}`}
                        className="text-xs text-neutral-900 underline"
                      >
                        {score ? "Revise & resubmit" : "Score this week"}
                      </Link>
                    ) : (
                      <Link
                        href={`/team/${report.id}`}
                        className="text-xs text-neutral-500 underline"
                      >
                        View
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
            {reports.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-neutral-400">
                  No direct reports.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
