import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RATING_LABEL } from "@/lib/scoring";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";
import { diffRatings, parseRevisionHistory } from "@/lib/performance/scoreRevisions";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { overrideScoreAction } from "./actions";
import type { Rating } from "@/generated/prisma/client";
import NoAccess from "@/components/NoAccess";

const OPTIONS: Rating[] = ["MET", "PARTIAL", "NOT_MET"];
const STATUS_LABEL: Record<string, string> = { PENDING: "Pending approval", APPROVED: "Approved", REJECTED: "Changes requested" };

export default async function ScoreDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ scoreId: string }>;
   searchParams: Promise<{ error?: string; overridden?: string }>;
}) {
   const user = await requireUser();
   if (!hasCapability(user, "canManagePerformance")) return <NoAccess />;
   const { scoreId } = await params;
   const { error, overridden } = await searchParams;

   const score = await prisma.weeklyScore.findUnique({
      where: { id: Number(scoreId) },
      include: {
         targetUser: { select: { fullName: true } },
         scorer: { select: { fullName: true } },
         lastOverriddenBy: { select: { fullName: true } },
         reviewPeriod: { select: { label: true } },
         scoreItems: { orderBy: { order: "asc" } },
         approvalSteps: { orderBy: { stepOrder: "asc" }, include: { approver: { select: { fullName: true } } } },
      },
   });
   if (!score) notFound();

   const history = parseRevisionHistory(score.revisionHistory);
   const actorIds = [...new Set(history.flatMap((entry) => (entry.overriddenById ? [entry.overriddenById] : [])))];
   const actors = actorIds.length === 0 ? [] : await withAutomaticRelations(await prisma.user.findMany({ where: { id: { in: actorIds } }, select: userRef }));
   const actorName = new Map(actors.map((a) => [a.id, a.fullName]));
   const reason = describeOwnership({ ownerType: score.scoringOwnerType, resourceState: score.scoringResourceState, projectName: score.scoringProjectName, projectCount: score.scoringProjectCount });

   return (
      <div className="mx-auto max-w-4xl px-6 py-8">
         <Link href="/performance/scores" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; All scores</Link>
         <h1 className="mt-3 text-2xl font-bold text-ink">{score.targetUser.fullName} — {score.reviewPeriod?.label ?? score.isoWeek}</h1>
         <p className="mt-1 text-sm text-slate-500">
            <span data-testid="detail-score">{Math.round(score.averagePercent)}%</span> · {STATUS_LABEL[score.status]} · revision {score.revision}
         </p>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</div>}
         {overridden && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Override recorded. The previous result is preserved in the history below.</div>}

         <Card className="mt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Scoring owner</h2>
            <p className="mt-1 text-sm text-ink" data-testid="detail-owner">Scorer: {score.scorer.fullName}</p>
            <p className="text-sm text-slate-500" data-testid="detail-owner-reason">Reason: {reason}</p>
            {score.scoringOwnershipDate && <p className="text-xs text-slate-400">Ownership evaluated as of {score.scoringOwnershipDate.toLocaleDateString()} (end of the review period). This never changes when resources move later.</p>}
            {score.lastOverriddenAt && (
               <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="detail-overridden">
                  Adjusted by Management ({score.lastOverriddenBy?.fullName}) on {score.lastOverriddenAt.toLocaleString()}: {score.lastOverrideReason}
               </p>
            )}
         </Card>

         <Card className="mt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Approval steps (kept as recorded)</h2>
            <ol className="mt-2 space-y-1 text-sm text-slate-600">
               {score.approvalSteps.map((step) => <li key={step.id}>{step.stepOrder + 1}. {step.approver.fullName} — {step.status.toLowerCase()}</li>)}
               {score.approvalSteps.length === 0 && <li className="text-slate-400">None (auto-approved).</li>}
            </ol>
         </Card>

         <form action={overrideScoreAction} className="mt-4 space-y-3">
            <input type="hidden" name="weeklyScoreId" value={score.id} />
            <h2 className="text-lg font-semibold text-ink">Ratings and Management override</h2>
            {score.scoreItems.map((item, index) => (
               <Card key={item.id}>
                  <p className="text-sm text-slate-800"><span className="mr-1 text-slate-400">{index + 1}.</span>{item.kpiText} <span className="text-xs text-slate-400">({Math.round(item.weight * 10) / 10}%)</span></p>
                  <div className="mt-2 flex gap-2">
                     {OPTIONS.map((option) => (
                        <label key={option}>
                           <input type="radio" name={`kpi-${item.templateItemId}`} value={option} defaultChecked={item.rating === option} className="peer sr-only" />
                           <span className="inline-flex cursor-pointer items-center rounded-full border border-slate-200 px-3.5 py-1.5 text-sm font-medium text-slate-600 peer-checked:border-transparent peer-checked:bg-primary peer-checked:text-white">
                              {RATING_LABEL[option]}
                           </span>
                        </label>
                     ))}
                  </div>
               </Card>
            ))}
            <Card>
               <label className="block text-sm font-medium text-slate-600">Comment
                  <textarea name="comment" rows={2} defaultValue={score.comment ?? ""} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
               </label>
               <label className="mt-3 block text-sm font-medium text-slate-600">Reason for override (required)
                  <textarea name="reason" rows={2} required minLength={10} placeholder="Explain why this score is being changed" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
               </label>
               <div className="mt-3">
                  <Button type="submit">Apply Management override</Button>
                  <p className="mt-1 text-xs text-slate-400">The original scorer and approval history stay unchanged. The previous score is saved as a revision.</p>
               </div>
            </Card>
         </form>

         <h2 className="mt-8 text-lg font-semibold text-ink">History</h2>
         <div className="mt-3 space-y-3" data-testid="revision-history">
            <Card>
               <p className="text-sm font-medium text-ink">Revision {score.revision} — current</p>
               <p className="text-xs text-slate-500">{Math.round(score.averagePercent)}% · {STATUS_LABEL[score.status]}</p>
            </Card>
            {[...history].reverse().map((entry, index) => (
               <Card key={index}>
                  {entry.kind === "MANAGEMENT_OVERRIDE" ? (
                     <div data-testid="history-override">
                        <p className="text-sm font-medium text-amber-800">Management override — revision {entry.revision} replaced</p>
                        <p className="text-xs text-slate-500">
                           By {entry.overriddenById ? actorName.get(entry.overriddenById) ?? "Management" : "Management"} on {entry.at ? new Date(entry.at).toLocaleString() : "—"}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">Reason: {entry.overrideReason}</p>
                        <p className="mt-1 text-sm text-slate-600">Score {Math.round(entry.averagePercent ?? 0)}% → {Math.round(entry.after?.averagePercent ?? 0)}%</p>
                        <ul className="mt-1 text-xs text-slate-500">
                           {diffRatings(entry.ratings, entry.after?.ratings ?? []).map((change) => (
                              <li key={change.templateItemId ?? change.kpiText}>{change.kpiText}: {RATING_LABEL[change.before as Rating] ?? change.before} → {RATING_LABEL[change.after as Rating] ?? change.after}</li>
                           ))}
                        </ul>
                     </div>
                  ) : (
                     <div>
                        <p className="text-sm font-medium text-ink">Earlier submission — revision {entry.revision}</p>
                        <p className="text-xs text-slate-500">{Math.round(entry.averagePercent ?? 0)}% · {entry.status ? STATUS_LABEL[entry.status] ?? entry.status : ""}{entry.rejectionNote ? ` · Changes requested: ${entry.rejectionNote}` : ""}</p>
                     </div>
                  )}
               </Card>
            ))}
            {history.length === 0 && <p className="text-sm text-slate-400">No earlier revisions.</p>}
         </div>
         <div className="mt-6 flex gap-2"><Badge variant="neutral">Scorer never changes</Badge></div>
      </div>
   );
}
