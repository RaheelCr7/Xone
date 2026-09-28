import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getScoringPolicy } from "@/lib/scoringPolicy";
import {
  addKpiAction,
  batchUpdateKpisAction,
  createRoleAction,
  createTemplateFromRoleKpisAction,
  deleteKpiAction,
  deleteRoleAction,
  activateTemplateAction,
  createReviewPeriodAction,
  retireTemplateAction,
  transitionReviewPeriodAction,
  updateRoleAction,
} from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Toggle from "@/components/ui/Toggle";
import RoleKpiChipEditor from "@/components/RoleKpiChipEditor";

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageStaffRoles");
  const { error } = await searchParams;

  const roles = await prisma.role.findMany({
    select: {
      id: true,
      name: true,
      isTopOfHierarchy: true,
      warningPolicyApplies: true,
      notificationsEnabled: true,
      departmentId: true,
      _count: { select: { users: { where: { isActive: true } } } },
      kpis: {
        select: { id: true, text: true, weight: true },
        orderBy: { order: "asc" },
      },
      kpiTemplates: {
        select: { id: true, version: true, status: true, effectiveFrom: true, effectiveUntil: true, _count: { select: { items: true } } },
        orderBy: { version: "desc" },
      },
    },
    orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
  });
  const departments = await prisma.department.findMany({ orderBy: { name: "asc" } });
  const reviewPeriods = await prisma.reviewPeriod.findMany({ orderBy: { startDate: "desc" }, take: 12 });
  const scoringPolicy = await getScoringPolicy();

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Staff Roles &amp; KPIs</h1>
      <p className="mt-1 text-sm text-slate-500">
        Staff roles are fully configurable. Flags control what a staff role can do, and each one has
        its own editable KPI list — nothing here is hardcoded. Anyone with direct reports
        automatically gets a team Dashboard, regardless of staff role.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-[#16213e]">Add staff role</h2>
        <Card className="mt-3">
          <form action={createRoleAction} className="flex flex-wrap items-center gap-4">
            <input
              name="name"
              placeholder="Staff role name"
              required
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
<select name="departmentId" defaultValue={""} className="rounded-full border border-slate-200 px-3 py-1.5 text-sm" data-testid="role-department">
              <option value="">No department</option>
              {departments.map((d) => (<option key={d.id} value={d.id}>{d.name}</option>))}
            </select>
            <FlagCheckbox
              name="isTopOfHierarchy"
              label="Top of hierarchy (no manager, never scored, sees whole org)"
            />
            <FlagCheckbox name="warningPolicyApplies" label="Warning policy applies" />
            <FlagCheckbox name="notificationsEnabled" label="Notifications enabled" defaultChecked />
            <Button type="submit">Create role</Button>
          </form>
        </Card>
      </section>

      <section className="mt-8 space-y-4">
        <h2 className="text-sm font-semibold text-[#16213e]">All staff roles</h2>
        {roles.map((role) => (
          <Card key={role.id}>
            <form action={updateRoleAction} className="flex flex-wrap items-center gap-4">
              <input type="hidden" name="roleId" value={role.id} />
              <input
                name="name"
                defaultValue={role.name}
                required
                className="w-40 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
<select name="departmentId" defaultValue={role.departmentId ?? ""} className="rounded-full border border-slate-200 px-3 py-1.5 text-sm" data-testid="role-department">
              <option value="">No department</option>
              {departments.map((d) => (<option key={d.id} value={d.id}>{d.name}</option>))}
            </select>
              <FlagCheckbox
                name="isTopOfHierarchy"
                label="Top of hierarchy"
                defaultChecked={role.isTopOfHierarchy}
              />
              <FlagCheckbox
                name="warningPolicyApplies"
                label="Warning policy applies"
                defaultChecked={role.warningPolicyApplies}
              />
              <FlagCheckbox
                name="notificationsEnabled"
                label="Notifications enabled"
                defaultChecked={role.notificationsEnabled}
              />
              <span className="text-xs text-slate-400">{role._count.users} active user(s)</span>
              <div className="ml-auto flex items-center gap-3">
                <button type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
                  Save
                </button>
                <button
                  type="submit"
                  formAction={deleteRoleAction}
                  className="text-xs font-medium text-rose-600 hover:text-rose-800"
                >
                  Delete
                </button>
              </div>
            </form>

            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                KPIs scored for this staff role
              </p>
              <div className="mt-2">
                <RoleKpiChipEditor
                  roleId={role.id}
                  kpis={role.kpis}
                  batchUpdateKpisAction={batchUpdateKpisAction}
                  deleteKpiAction={deleteKpiAction}
                />
              </div>

              <form action={addKpiAction} className="mt-3 flex gap-2">
                <input type="hidden" name="roleId" value={role.id} />
                <input
                  name="text"
                  placeholder="Add a KPI line"
                  required
                  className="flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
                />
                <Button type="submit" variant="outline">
                  Add KPI
                </Button>
              </form>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Versioned KPI templates</p>
                <form action={createTemplateFromRoleKpisAction}>
                  <input type="hidden" name="roleId" value={role.id} />
                  <Button type="submit" variant="outline">Create draft from current KPIs</Button>
                </form>
              </div>
              {role.kpiTemplates.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">No templates yet. Create a draft, then activate it for a date range.</p>
              ) : (
                <div className="mt-2 space-y-2 text-sm">
                  {role.kpiTemplates.map((template) => (
                    <div key={template.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                      <span className="font-medium text-[#16213e]">v{template.version}</span>
                      <span className="text-slate-500">{template.status} · {template._count.items} KPI(s)</span>
                      <span className="text-xs text-slate-400">{template.effectiveFrom ? template.effectiveFrom.toLocaleDateString() : "not active"}{template.effectiveUntil ? ` → ${template.effectiveUntil.toLocaleDateString()}` : ""}</span>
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
        ))}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-[#16213e]">Review periods</h2>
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
              <span className="font-medium text-[#16213e]">{period.label}</span>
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


function FlagCheckbox({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return <Toggle name={name} defaultChecked={defaultChecked} label={label} />;
}
