import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentIsoWeek } from "@/lib/isoWeek";
import { RATING_LABEL } from "@/lib/scoring";
import type { Rating } from "@/generated/prisma/client";
import { submitScoreAction } from "./actions";

const RATING_OPTIONS: Rating[] = ["MET", "PARTIAL", "NOT_MET"];

export default async function ScoreTeamMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { userId } = await params;
  const { error } = await searchParams;
  const targetUserId = Number(userId);

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target || !target.isActive) notFound();
  if (target.reportsToId !== user.id) {
    redirect(`/team?error=${encodeURIComponent("You can only score your own direct reports.")}`);
  }

  const kpis = await prisma.kpi.findMany({
    where: { designationId: target.designationId ?? undefined },
    orderBy: { order: "asc" },
  });

  const isoWeek = currentIsoWeek();
  const existing = await prisma.weeklyScore.findUnique({
    where: { targetUserId_isoWeek: { targetUserId, isoWeek } },
    include: { scoreItems: { orderBy: { order: "asc" } } },
  });

  const readOnly = existing != null && existing.status !== "REJECTED";
  const ratingByKpiId = new Map(existing?.scoreItems.map((item) => [item.kpiId, item.rating]) ?? []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">
        Score {target.fullName} — Week {isoWeek}
      </h1>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      {existing?.status === "REJECTED" && existing.rejectionNote && (
        <div className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <strong>Changes requested:</strong> {existing.rejectionNote}
        </div>
      )}

      {readOnly && existing && (
        <div className="mt-4 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
          {existing.status === "APPROVED"
            ? "This score is approved and locked."
            : "This score has been submitted and is awaiting approval — it can't be edited right now."}
          {" "}Average: {Math.round(existing.averagePercent)}%
        </div>
      )}

      <form action={submitScoreAction} className="mt-6 space-y-5">
        <input type="hidden" name="targetUserId" value={target.id} />

        <ol className="space-y-4">
          {kpis.map((kpi, index) => (
            <li key={kpi.id} className="rounded-lg border border-neutral-200 bg-white p-4">
              <p className="text-sm text-neutral-900">
                <span className="mr-1 text-neutral-400">{index + 1}.</span>
                {kpi.text}
              </p>
              <div className="mt-2 flex gap-4">
                {RATING_OPTIONS.map((option) => (
                  <label key={option} className="flex items-center gap-1.5 text-sm text-neutral-700">
                    <input
                      type="radio"
                      name={`kpi-${kpi.id}`}
                      value={option}
                      required
                      disabled={readOnly}
                      defaultChecked={ratingByKpiId.get(kpi.id) === option}
                    />
                    {RATING_LABEL[option]}
                  </label>
                ))}
              </div>
            </li>
          ))}
          {kpis.length === 0 && (
            <li className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-400">
              This designation has no KPIs yet. Add some from Admin → Designations &amp; KPIs.
            </li>
          )}
        </ol>

        <div>
          <label className="block text-sm font-medium text-neutral-700">Comment (optional)</label>
          <textarea
            name="comment"
            rows={3}
            disabled={readOnly}
            defaultValue={existing?.comment ?? ""}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm disabled:bg-neutral-100"
          />
        </div>

        {!readOnly && kpis.length > 0 && (
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Submit for approval
          </button>
        )}
      </form>
    </div>
  );
}
