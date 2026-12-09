import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import {
  activateTemplateAction,
  addKpiAction,
  batchUpdateKpisAction,
  createReviewPeriodAction,
  createTemplateFromRoleKpisAction,
  deleteKpiAction,
  retireTemplateAction,
  transitionReviewPeriodAction,
} from "../roles/actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import RoleKpiChipEditor from "@/components/RoleKpiChipEditor";

export default async function AdminKpisPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; role?: string }>;
}) {
  await requireCapability("canManageStaffRoles");
  const { error, role: roleParam } = await searchParams;

  const roles = await prisma.role.findMany({
    select: { id: true, name: true, _count: { select: { kpis: true } } },
    orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
  });
  const selectedId = roles.find((r) => String(r.id) === roleParam)?.id ?? roles[0]?.id ?? null;
  const selected = selectedId
    ? await prisma.role.findUnique({
        where: { id: selectedId },
        select: {
          id: true,
          name: true,
          isTopOfHierarchy: true,
          kpis: { select: { id: true, text: true, weight: true }, orderBy: { order: "asc" } },
          kpiTemplates: {
            select: { id: true, version: true, status: true, effectiveFrom: true, effectiveUntil: true, _count: { select: { items: true } } },
            orderBy: { version: "desc" },
          },
        },
      })
    : null;
  const reviewPeriods = await prisma.reviewPeriod.findMany({ orderBy: { startDate: "desc" }, take: 12 });
  const scoringPolicy = await getScoringPolicy();

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">KPIs &amp; Reviews</h1>
      <p className="mt-1 text-sm text-slate-500">
        Pick an employee role to edit the KPIs it is scored on and its versioned templates. Review periods are shared by everyone.
        Roles themselves are managed on{" "}
        <Link href="/admin/roles" className="font-medium text-primary hover:underline">Employee Roles</Link>.
      </p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-ink">KPIs by employee role</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {roles.map((r) => {
            const active = r.id === selectedId;
            return (
              <Link
                key={r.id}
                href={`/admin/kpis?role=${r.id}`}
                className={`rounded-full px-3 py-1 text-sm ${active ? "bg-primary font-medium text-on-primary" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {r.name} <span className={active ? "opacity-80" : "text-slate-400"}>{r._count.kpis}</span>
              </Link>
            );
          })}
          {roles.length === 0 && <p className="text-sm text-slate-400">No employee roles yet. Add one on Employee Roles first.</p>}
        </div>

        {selected && (
          <Card className="mt-4">
            <p className="text-base font-semibold text-ink">{selected.name}</p>
            {selected.isTopOfHierarchy && (
              <p className="mt-1 text-xs text-slate-500">This role is top of hierarchy, so it is never scored and its KPIs are not used.</p>
            )}

            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">KPIs scored for this employee role</p>
              <div className="mt-2">
                <RoleKpiChipEditor
                  key={selected.id}
                  roleId={selected.id}
                  kpis={selected.kpis}
                  batchUpdateKpisAction={batchUpdateKpisAction}
                  deleteKpiAction={deleteKpiAction}
                />
              </div>
              <form action={addKpiAction} className="mt-3 flex gap-2">
                <input type="hidden" name="roleId" value={selected.id} />
                <input
                  name="text"
                  placeholder="Add a KPI line"
                  required
                  className="flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
                />
                <Button type="submit" variant="outline">Add KPI</Button>
              </form>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Versioned KPI templates</p>
                <form action={createTemplateFromRoleKpisAction}>
                  <input type="hidden" name="roleId" value={selected.id} />
                  <Button type="submit" variant="outline">Create draft from current KPIs</Button>
                </form>
              </div>
              {selected.kpiTemplates.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">No templates yet. Create a draft, then activate it for a date range.</p>
              ) : (
                <div className="mt-2 space-y-2 text-sm">
                  {selected.kpiTemplates.map((template) => (
                    <div key={template.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                      <span className="font-medium text-ink">v{template.version}</span>
                      <span className="text-slate-500">{template.status} · {template._count.items} KPI(s)</span>
                      <span className="text-xs text-slate-400">
                        {template.effectiveFrom ? template.effectiveFrom.toLocaleDateString() : "not active"}
                        {template.effectiveUntil ? ` → ${template.effectiveUntil.toLocaleDateString()}` : ""}
                      </span>
                      {template.status === "DRAFT" && (
                        <form action={activateTemplateAction} className="ml-auto flex items-center gap-2">
                          <input type="hidden" name="templateId" value={template.id} />
                          <input type="date" name="effectiveFrom" required className="rounded border border-slate-200 px-2 py-1 text-xs" />
                          <input type="date" name="effectiveUntil" className="rounded border border-slate-200 px-2 py-1 text-xs" />
                          <Button type="submit" variant="secondary">Activate</Button>
                        </form>
                      )}
                      {template.status === "ACTIVE" && (
                        <form action={retireTemplateAction} className="ml-auto flex items-center gap-2">
                          <input type="hidden" name="templateId" value={template.id} />
                          <input type="date" name="effectiveUntil" required className="rounded border border-slate-200 px-2 py-1 text-xs" />
                          <Button type="submit" variant="outline">Retire</Button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-ink">Review periods</h2>
        <Card className="mt-3">
          <form action={createReviewPeriodAction} className="flex flex-wrap items-end gap-3">
            <label className="text-xs text-slate-500">Type<select name="type" defaultValue={scoringPolicy.defaultReviewFrequency} className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm"><option>WEEKLY</option><option>MONTHLY</option><option>QUARTERLY</option><option>ANNUAL</option></select></label>
            <label className="text-xs text-slate-500">Label<input name="label" required placeholder="2026-W39" className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm" /></label>
            <label className="text-xs text-slate-500">Start<input name="startDate" type="date" required className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm" /></label>
            <label className="text-xs text-slate-500">End<input name="endDate" type="date" required className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm" /></label>
            <label className="text-xs text-slate-500">Scoring deadline<input name="scoringDeadline" type="date" className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm" /></label>
            <label className="text-xs text-slate-500">Approval deadline<input name="approvalDeadline" type="date" className="mt-1 block rounded border border-slate-200 px-2 py-1.5 text-sm" /></label>
            <Button type="submit">Create period</Button>
          </form>
        </Card>
        <div className="mt-3 space-y-2">
          {reviewPeriods.map((period) => (
            <Card key={period.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="font-medium text-ink">{period.label}</span>
              <span className="text-sm text-slate-500">{period.type} · {period.startDate.toLocaleDateString()} → {period.endDate.toLocaleDateString()}</span>
              <span className="text-xs font-semibold text-slate-500">{period.status}</span>
              {period.status !== "CLOSED" && (
                <form action={transitionReviewPeriodAction} className="ml-auto">
                  <input type="hidden" name="reviewPeriodId" value={period.id} />
                  <input type="hidden" name="status" value={period.status === "UPCOMING" ? "OPEN" : period.status === "OPEN" ? "SCORING" : period.status === "SCORING" ? "APPROVAL" : "CLOSED"} />
                  <Button type="submit" variant="outline">Advance</Button>
                </form>
              )}
            </Card>
          ))}
          {reviewPeriods.length === 0 && <p className="text-sm text-slate-400">No review periods configured.</p>}
        </div>
      </section>
    </div>
  );
}
