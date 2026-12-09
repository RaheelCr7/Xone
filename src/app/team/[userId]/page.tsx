import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { notFound, redirect } from "next/navigation";
import { requireUser, requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RATING_LABEL, getScoringTemplateForUser, resolveReviewPeriod } from "@/lib/scoring";
import { getAuthorizedResourceContext } from "@/lib/resource/public";
import { authorizeScoring } from "@/lib/performance/scoringOwnership";
import { describeOwnership } from "@/lib/performance/scoringOwnershipCore";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import type { Rating } from "@/generated/prisma/client";
import { submitScoreAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import { avatarUrl } from "@/lib/avatarUrl";

const RATING_OPTIONS: Rating[] = ["MET", "PARTIAL", "NOT_MET"];

export default async function ScoreTeamMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; edit?: string }>;
}) {
  const user = await requireUser();
  await requireCapability("canViewPerformanceDetail");
  const { userId } = await params;
  const { error, edit } = await searchParams;
  const targetUserId = Number(userId);

  const target = await withAutomaticRelations(await prisma.user.findUnique({ where: { id: targetUserId } }));
  if (!target || !target.isActive) notFound();

  const reviewPeriod = await resolveReviewPeriod(new Date()).catch((error) => {
    redirect(`/team?error=${encodeURIComponent(error instanceof Error ? error.message : "No open review period.")}`);
  });
  // F2: only the scoring owner may open the scoring form. An existing review is governed by its stored owner.
  const authorization = await authorizeScoring({ actorId: user.id, targetUserId, reviewPeriod });
  if (!authorization.allowed) redirect(`/team?error=${encodeURIComponent(authorization.message)}`);
  const template = await getScoringTemplateForUser(targetUserId, reviewPeriod.startDate).catch((error) => {
    redirect(`/team/${targetUserId}?error=${encodeURIComponent(error instanceof Error ? error.message : "No active KPI template.")}`);
  });
  const existing = await prisma.weeklyScore.findUnique({
    where: { targetUserId_reviewPeriodId: { targetUserId, reviewPeriodId: reviewPeriod.id } },
    include: { scoreItems: { orderBy: { order: "asc" } } },
  });
  const ownerReason = existing
    ? describeOwnership({ ownerType: existing.scoringOwnerType, resourceState: existing.scoringResourceState, projectName: existing.scoringProjectName, projectCount: existing.scoringProjectCount })
    : authorization.ownership ? describeOwnership(authorization.ownership) : "";

   const editRequested = edit === "1";
   const readOnly = existing != null && existing.status !== "REJECTED";
   const reopening = existing?.status === "REJECTED" && editRequested;
   const ratingByKpiId = new Map(existing?.scoreItems.map((item) => [item.templateItemId, item.rating]) ?? []);

   // Load Resource context (CONTEXT ONLY - does not affect scoring)
   const resourceCtx = await getAuthorizedResourceContext(user, targetUserId).catch(() => null);
   const userSkills = await getAuthorizedUserSkills(user, targetUserId).catch(() => []);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex items-center gap-3">
            <Avatar name={target.fullName} size={40} imageUrl={avatarUrl(target)} />
            <div>
               <h1 className="text-2xl font-bold text-ink">{target.fullName}</h1>
            <p className="text-sm text-slate-500">{reviewPeriod.label} · {template.version ? `KPI template v${template.version}` : ""}</p>
            <p className="text-xs text-slate-400" data-testid="ownership-reason">Scorer: {user.fullName} · Reason: {ownerReason}</p>
            </div>
         </div>

         {/* Resource Context Panel */}
         {resourceCtx && resourceCtx.currentAssignments.length > 0 && (
            <Card className="mt-4">
               <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Resource Context</h2>
               <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div>
                     <p className="text-xs text-slate-400">Total Allocation</p>
                     <p className="text-sm font-semibold text-ink">{resourceCtx.totalAllocation}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Available</p>
                     <p className="text-sm font-semibold text-ink">{resourceCtx.availableCapacity}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Projects</p>
                     <p className="text-sm font-semibold text-ink">{resourceCtx.currentAssignments.length}</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Upcoming Release</p>
                     <p className="text-sm font-semibold text-ink">{resourceCtx.upcomingReleases.length > 0 ? resourceCtx.upcomingReleases[0].releaseDate.toLocaleDateString() : "—"}</p>
                  </div>
               </div>
               <div className="mt-2 flex flex-wrap gap-2">
                  {resourceCtx.currentAssignments.slice(0, 3).map((a) => (
                     <Badge key={a.assignmentId} variant="neutral">{a.projectName} ({a.allocationPercentage}%)</Badge>
                  ))}
                  {userSkills.filter(s => s.isPrimary).slice(0, 3).map((s) => (
                     <Badge key={s.skillId} variant="success">{s.skillName}</Badge>
                  ))}
               </div>
            </Card>
         )}

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {existing?.status === "REJECTED" && existing.rejectionNote && (
        <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>Changes requested:</strong> {existing.rejectionNote}
        </div>
      )}

      {readOnly && existing && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          <span>
            {existing.status === "APPROVED"
              ? "This score is approved and locked."
              : "This score has been submitted and is awaiting approval."}
            {" "}Average: {Math.round(existing.averagePercent)}%
          </span>
          <a
            href={`/team/${targetUserId}?edit=1`}
            className="shrink-0 text-xs font-semibold text-sky-600 hover:text-sky-800"
          >
            Edit ratings
          </a>
        </div>
      )}

      {reopening && (
        <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Updating this week&apos;s ratings will restart the approval chain from the top
          {existing?.status === "APPROVED" ? " — the current approval will be undone." : "."}
        </div>
      )}

      <form action={submitScoreAction} className="mt-6 space-y-4">
        <input type="hidden" name="targetUserId" value={target.id} />

        <div className="space-y-3">
          {template.items.map((kpi, index) => (
            <Card key={kpi.id}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-slate-800">
                  <span className="mr-1 text-slate-400">{index + 1}.</span>
                  {kpi.text}
                </p>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                  {Math.round(kpi.weight * 10) / 10}%
                </span>
              </div>
              <div className="mt-3 flex gap-2">
                {RATING_OPTIONS.map((option) => (
                  <label key={option} className="group">
                    <input
                      type="radio"
                      name={`kpi-${kpi.id}`}
                      value={option}
                      required
                      disabled={readOnly}
                      defaultChecked={ratingByKpiId.get(kpi.id) === option}
                      className="peer sr-only"
                    />
                    <span className="inline-flex cursor-pointer items-center rounded-full border border-slate-200 px-3.5 py-1.5 text-sm font-medium text-slate-600 transition peer-checked:border-transparent peer-checked:bg-primary peer-checked:text-white peer-disabled:cursor-not-allowed peer-disabled:opacity-50">
                      {RATING_LABEL[option]}
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                <input name={`evidence-${kpi.id}`} disabled={readOnly} placeholder="Evidence or context (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-50" />
                <input name={`evidenceLink-${kpi.id}`} type="url" disabled={readOnly} placeholder="Reference link (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-50" />
              </div>
            </Card>
          ))}
          {template.items.length === 0 && (
            <Card className="text-sm text-slate-400">
              This employee role has no KPIs yet. Add some from Admin → KPIs &amp; Reviews.
            </Card>
          )}
        </div>

        <Card>
          <label className="block text-sm font-medium text-slate-600">Comment (optional)</label>
          <textarea
            name="comment"
            rows={3}
            disabled={readOnly}
            defaultValue={existing?.comment ?? ""}
            className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
          />
        </Card>

        <Card className="grid gap-4 md:grid-cols-3">
          <label className="block text-sm font-medium text-slate-600">What went well
            <textarea name="whatWentWell" rows={3} disabled={readOnly} defaultValue={existing?.whatWentWell ?? ""} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm font-medium text-slate-600">Improvement areas
            <textarea name="improvementAreas" rows={3} disabled={readOnly} defaultValue={existing?.improvementAreas ?? ""} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
          <label className="block text-sm font-medium text-slate-600">Next-period focus
            <textarea name="nextPeriodFocus" rows={3} disabled={readOnly} defaultValue={existing?.nextPeriodFocus ?? ""} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </label>
        </Card>

        {!readOnly && template.items.length > 0 && (
          <Button type="submit">{reopening ? "Resubmit for approval" : "Submit for approval"}</Button>
        )}
      </form>
    </div>
  );
}
