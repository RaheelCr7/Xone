import Link from "next/link";
import { requireUser, canViewStaffLevel } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPerformanceScope } from "@/lib/authorization";
import { RATING_LABEL } from "@/lib/scoring";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";

const STATUS_VARIANT: Record<string, "warning" | "success" | "danger"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Changes requested",
};

export default async function ReportsPage() {
  const user = await requireUser();
  const showLevel = canViewStaffLevel(user);
  const scopeIds = await getPerformanceScope(user);

  const [people, scores] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: scopeIds } },
      include: { role: true, department: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.weeklyScore.findMany({
      where: { targetUserId: { in: scopeIds } },
      orderBy: [{ reviewPeriod: { startDate: "desc" } }, { submittedAt: "desc" }],
      include: { scoreItems: { orderBy: { order: "asc" } }, scorer: true, reviewPeriod: { select: { label: true } } },
    }),
  ]);

  const scoresByPerson = new Map<number, typeof scores>();
  for (const score of scores) {
    const list = scoresByPerson.get(score.targetUserId) ?? [];
    list.push(score);
    scoresByPerson.set(score.targetUserId, list);
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-[#16213e]">Reports</h1>
          <p className="mt-1 text-sm text-slate-500">
            Weekly scoring history for everyone within your scope — expand a person to view it here,
            or export to CSV.
          </p>
        </div>
        {people.length > 1 && (
          <Link
            href="/reports/csv"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Download all (CSV)
          </Link>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {people.map((p) => {
          const personScores = scoresByPerson.get(p.id) ?? [];
          const latest = personScores[0];
          return (
            <Card key={p.id} className="p-0">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={p.fullName} size={32} imageUrl={avatarUrl(p)} />
                    <div>
                      <p className="text-sm font-semibold text-[#16213e]">
                        {p.fullName}
                        {p.id === user.id && (
                          <span className="ml-1 text-xs font-normal text-slate-400">(you)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-400">
                        {(showLevel ? p.role?.name : p.jobTitle) ?? "Super Admin"}
                        {p.department ? ` · ${p.department.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">
                      {personScores.length} review{personScores.length === 1 ? "" : "s"} recorded
                    </span>
                    {latest && (
                      <span className="flex items-center gap-2">
                        <Badge variant={STATUS_VARIANT[latest.status]}>
                          {STATUS_LABEL[latest.status]}
                        </Badge>
                        <span className="text-sm font-medium text-slate-600">
                          {Math.round(latest.averagePercent)}%
                        </span>
                      </span>
                    )}
                    <Link
                      href={`/reports/csv/${p.id}`}
                      className="text-xs font-medium text-sky-600 hover:text-sky-800"
                    >
                      Download CSV
                    </Link>
                  </div>
                </summary>

                <div className="border-t border-slate-100 px-5 pb-5 pt-3">
                  {personScores.length === 0 ? (
                    <p className="text-sm text-slate-400">No reviews recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {personScores.map((score) => (
                        <details key={score.id} className="rounded-xl bg-slate-50 px-3 py-2">
                          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[#16213e]">
                              {scorePeriodLabel(score)}
                            </span>
                            <span className="flex items-center gap-2">
                              <span className="text-xs text-slate-400">
                                Scored by {score.scorer.fullName}
                              </span>
                              <Badge variant={STATUS_VARIANT[score.status]}>
                                {STATUS_LABEL[score.status]}
                              </Badge>
                              <span className="text-sm font-medium text-slate-600">
                                {Math.round(score.averagePercent)}%
                              </span>
                            </span>
                          </summary>
                          <div className="mt-2 border-t border-slate-200 pt-2">
                            {score.comment && (
                              <p className="mb-2 text-xs text-slate-500">
                                <strong>Comment:</strong> {score.comment}
                              </p>
                            )}
                            <ol className="space-y-1">
                              {score.scoreItems.map((item, index) => (
                                <li
                                  key={item.id}
                                  className="flex items-center justify-between text-xs text-slate-600"
                                >
                                  <span>
                                    <span className="mr-1 text-slate-400">{index + 1}.</span>
                                    {item.kpiText}
                                  </span>
                                  <span className="font-medium">{RATING_LABEL[item.rating]}</span>
                                </li>
                              ))}
                              {score.scoreItems.length === 0 && (
                                <li className="text-xs text-slate-400">No KPI ratings recorded.</li>
                              )}
                            </ol>
                          </div>
                        </details>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </Card>
          );
        })}
        {people.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No one is in your reporting scope yet.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
