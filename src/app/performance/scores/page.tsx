import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";
import { listOwnershipProblems } from "@/lib/performance/scoringQueue";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const STATUS_LABEL: Record<string, string> = { PENDING: "Pending approval", APPROVED: "Approved", REJECTED: "Changes requested" };
const STATUS_VARIANT: Record<string, "warning" | "success" | "danger"> = { PENDING: "warning", APPROVED: "success", REJECTED: "danger" };

export default async function ScoreLedgerPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
   const user = await requireUser();
   if (!hasCapability(user, "canManagePerformance")) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;
   const { period } = await searchParams;
   const periodId = Number(period) || undefined;

   const [periods, scores, current] = await Promise.all([
      prisma.reviewPeriod.findMany({ orderBy: { startDate: "desc" }, take: 30, select: { id: true, label: true } }),
      prisma.weeklyScore.findMany({
         where: periodId ? { reviewPeriodId: periodId } : {},
         orderBy: [{ reviewPeriod: { startDate: "desc" } }, { id: "desc" }],
         take: 200,
         include: {
            targetUser: { select: { fullName: true } },
            scorer: { select: { fullName: true } },
            reviewPeriod: { select: { label: true } },
         },
      }),
      findCurrentReviewPeriod(new Date()).catch(() => null),
   ]);
   const problems = current ? await listOwnershipProblems(current) : [];

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">All scores</h1>
         <p className="mt-1 text-sm text-slate-500">Organization-wide scores, who owned scoring for each and why. Open a score to see its history or apply a controlled Management override.</p>

         <form className="mt-4 flex items-end gap-3" method="get">
            <label className="text-xs text-slate-500">Review period
               <select name="period" defaultValue={periodId ?? ""} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  <option value="">All periods</option>
                  {periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
               </select>
            </label>
            <button type="submit" className="rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-600">Filter</button>
         </form>

         {problems.length > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status" data-testid="ownership-problems">
               <strong>{problems.length} people cannot be scored yet in {current?.label}</strong> because their scoring owner cannot be resolved:
               <ul className="mt-1 list-disc pl-5">
                  {problems.slice(0, 8).map((p) => <li key={p.userId}><span className="font-medium">{p.fullName}</span> — {p.message}</li>)}
               </ul>
               {problems.length > 8 && <p className="mt-1">and {problems.length - 8} more.</p>}
            </div>
         )}

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Employee</th>
                     <th className="px-5 py-3">Period</th>
                     <th className="px-5 py-3">Scorer</th>
                     <th className="px-5 py-3">Why</th>
                     <th className="px-5 py-3 text-center">Score</th>
                     <th className="px-5 py-3">Status</th>
                     <th className="px-5 py-3"></th>
                  </tr>
               </thead>
               <tbody>
                  {scores.map((score) => (
                     <tr key={score.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50" data-testid="ledger-row">
                        <td className="px-5 py-3 font-medium text-[#16213e]">{score.targetUser.fullName}</td>
                        <td className="px-5 py-3 text-slate-500">{score.reviewPeriod?.label ?? score.isoWeek}</td>
                        <td className="px-5 py-3 text-slate-600">{score.scorer.fullName}</td>
                        <td className="px-5 py-3 text-slate-500">{describeOwnership({ ownerType: score.scoringOwnerType, resourceState: score.scoringResourceState, projectName: score.scoringProjectName, projectCount: score.scoringProjectCount })}</td>
                        <td className="px-5 py-3 text-center font-medium">
                           {Math.round(score.averagePercent)}%
                           {score.lastOverriddenAt && <Badge variant="warning">Adjusted</Badge>}
                        </td>
                        <td className="px-5 py-3"><Badge variant={STATUS_VARIANT[score.status]}>{STATUS_LABEL[score.status]}</Badge></td>
                        <td className="px-5 py-3"><Link href={`/performance/scores/${score.id}`} className="text-xs font-medium text-sky-600 hover:text-sky-800">Open</Link></td>
                     </tr>
                  ))}
                  {scores.length === 0 && <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-400">No scores yet.</td></tr>}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
