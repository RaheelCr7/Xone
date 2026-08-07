import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentIsoWeek } from "@/lib/isoWeek";
import { RATING_LABEL } from "@/lib/scoring";
import type { Rating } from "@/generated/prisma/client";
import { submitScoreAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";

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
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="flex items-center gap-3">
        <Avatar name={target.fullName} size={40} imageUrl={avatarUrl(target)} />
        <div>
          <h1 className="text-2xl font-bold text-[#16213e]">{target.fullName}</h1>
          <p className="text-sm text-slate-500">Week {isoWeek}</p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {existing?.status === "REJECTED" && existing.rejectionNote && (
        <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>Changes requested:</strong> {existing.rejectionNote}
        </div>
      )}

      {readOnly && existing && (
        <div className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          {existing.status === "APPROVED"
            ? "This score is approved and locked."
            : "This score has been submitted and is awaiting approval — it can't be edited right now."}
          {" "}Average: {Math.round(existing.averagePercent)}%
        </div>
      )}

      <form action={submitScoreAction} className="mt-6 space-y-4">
        <input type="hidden" name="targetUserId" value={target.id} />

        <div className="space-y-3">
          {kpis.map((kpi, index) => (
            <Card key={kpi.id}>
              <p className="text-sm text-slate-800">
                <span className="mr-1 text-slate-400">{index + 1}.</span>
                {kpi.text}
              </p>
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
                    <span className="inline-flex cursor-pointer items-center rounded-full border border-slate-200 px-3.5 py-1.5 text-sm font-medium text-slate-600 transition peer-checked:border-transparent peer-checked:bg-gradient-to-r peer-checked:from-[#38bdf8] peer-checked:to-[#14b8a6] peer-checked:text-white peer-disabled:cursor-not-allowed peer-disabled:opacity-50">
                      {RATING_LABEL[option]}
                    </span>
                  </label>
                ))}
              </div>
            </Card>
          ))}
          {kpis.length === 0 && (
            <Card className="text-sm text-slate-400">
              This designation has no KPIs yet. Add some from Admin → Designations &amp; KPIs.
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

        {!readOnly && kpis.length > 0 && <Button type="submit">Submit for approval</Button>}
      </form>
    </div>
  );
}
