import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import { avatarUrl } from "@/lib/avatarUrl";
import { resolveConcernAction } from "./actions";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";

export default async function ConcernsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; raised?: string; resolved?: string }>;
}) {
  const user = await requireUser();
  const { error, raised, resolved } = await searchParams;

  const isTopOfHierarchy = user.role?.isTopOfHierarchy ?? false;

  const [received, ownRaised] = await Promise.all([
    isTopOfHierarchy
      ? prisma.concern.findMany({
          include: { raisedBy: true, weeklyScore: { include: { reviewPeriod: { select: { label: true } } } } },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        })
      : prisma.concern.findMany({
          where: { raisedBy: { reportsToId: user.id } },
          include: { raisedBy: true, weeklyScore: { include: { reviewPeriod: { select: { label: true } } } } },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        }),
    prisma.concern.findMany({
      where: { raisedById: user.id },
      include: { resolvedBy: true, weeklyScore: { include: { reviewPeriod: { select: { label: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Requests</h1>
      <p className="mt-1 text-sm text-slate-500">
        Raise a request about your own score from your scorecard history, or review requests raised
        by your reports here.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {raised && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Request raised — your manager and leadership have been notified.
        </div>
      )}
      {resolved && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Request resolved.
        </div>
      )}

      {(isTopOfHierarchy || received.length > 0) && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-[#16213e]">Needs your attention</h2>
          <div className="mt-3 space-y-3">
            {received.map((concern) => (
              <Card key={concern.id}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={concern.raisedBy.fullName} size={32} imageUrl={avatarUrl(concern.raisedBy)} />
                    <div>
                      <p className="text-sm font-semibold text-[#16213e]">{concern.raisedBy.fullName}</p>
                      <p className="text-xs text-slate-400">
                        {scorePeriodLabel(concern.weeklyScore)} — {Math.round(concern.weeklyScore.averagePercent)}%
                      </p>
                    </div>
                  </div>
                  <Badge variant={concern.status === "OPEN" ? "warning" : "success"}>
                    {concern.status === "OPEN" ? "Open" : "Resolved"}
                  </Badge>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{concern.note}</p>

                {concern.status === "RESOLVED" && concern.resolutionNote && (
                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
                    <strong>Response:</strong> {concern.resolutionNote}
                  </div>
                )}

                {concern.status === "OPEN" && (
                  <details className="mt-3">
                    <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
                      Respond &amp; resolve
                    </summary>
                    <form
                      action={resolveConcernAction}
                      className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3"
                    >
                      <input type="hidden" name="concernId" value={concern.id} />
                      <textarea
                        name="resolutionNote"
                        rows={2}
                        placeholder="Optional response…"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      />
                      <Button type="submit" variant="secondary" className="text-xs">
                        Mark resolved
                      </Button>
                    </form>
                  </details>
                )}
              </Card>
            ))}
            {received.length === 0 && (
              <Card>
                <p className="text-sm text-slate-400">Nothing needs your attention right now.</p>
              </Card>
            )}
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#16213e]">Requests you&apos;ve raised</h2>
        <div className="mt-3 space-y-3">
          {ownRaised.map((concern) => (
            <Card key={concern.id}>
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#16213e]">
                  {scorePeriodLabel(concern.weeklyScore)} — {Math.round(concern.weeklyScore.averagePercent)}%
                </p>
                <Badge variant={concern.status === "OPEN" ? "warning" : "success"}>
                  {concern.status === "OPEN" ? "Open" : "Resolved"}
                </Badge>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{concern.note}</p>
              {concern.status === "RESOLVED" && (
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  <strong>Response{concern.resolvedBy ? ` from ${concern.resolvedBy.fullName}` : ""}:</strong>{" "}
                  {concern.resolutionNote || "Resolved."}
                </div>
              )}
            </Card>
          ))}
          {ownRaised.length === 0 && (
            <Card>
              <p className="text-sm text-slate-400">
                You haven&apos;t raised any requests. You can raise one from your scorecard history.
              </p>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
