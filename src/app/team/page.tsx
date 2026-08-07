import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDirectReports } from "@/lib/hierarchy";
import { prisma } from "@/lib/prisma";
import { currentIsoWeek } from "@/lib/isoWeek";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";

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

export default async function TeamPage() {
  const user = await requireUser();
  const reports = await getDirectReports(user.id);
  const isoWeek = currentIsoWeek();

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: reports.map((r) => r.id) }, isoWeek },
  });
  const scoreByUserId = new Map(scores.map((s) => [s.targetUserId, s]));

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Score my team</h1>
      <p className="mt-1 text-sm text-slate-500">
        Week {isoWeek} — each person is scored once per week by their direct manager.
      </p>

      <Card className="mt-6 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-5 py-3">Name</th>
              <th className="px-5 py-3">This week</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => {
              const score = scoreByUserId.get(report.id);
              const canScore = !score || score.status === "REJECTED";
              return (
                <tr key={report.id} className="border-b border-slate-50 last:border-0">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={report.fullName} size={28} imageUrl={avatarUrl(report)} />
                      <span className="font-medium text-[#16213e]">{report.fullName}</span>
                    </div>
                  </td>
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
                        href={`/team/${report.id}`}
                        className="text-xs font-medium text-sky-600 hover:text-sky-800"
                      >
                        {score ? "Revise & resubmit" : "Score this week"}
                      </Link>
                    ) : (
                      <Link
                        href={`/team/${report.id}`}
                        className="text-xs font-medium text-slate-400 hover:text-slate-600"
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
                <td colSpan={3} className="px-5 py-8 text-center text-slate-400">
                  No direct reports.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
