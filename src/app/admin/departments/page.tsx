import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createDepartmentAction, deleteDepartmentAction, updateDepartmentAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";

const KIND_LABEL = { DEVELOPMENT: "Development", PMO: "PMO", SHARED_FUNCTION: "Shared Function" } as const;

export default async function AdminDepartmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireCapability("canManageDepartments");
  const { error } = await searchParams;

  const [departments, activeUsers] = await Promise.all([
    prisma.department.findMany({
      orderBy: { name: "asc" },
      include: {
        hod: { select: { id: true, fullName: true } },
        _count: { select: { users: { where: { isActive: true } } } },
        projects: { where: { active: true, project: { status: { notIn: ["COMPLETED", "CANCELLED"] } } }, select: { id: true } },
      },
    }),
    prisma.user.findMany({ where: { isActive: true, isSuspended: false }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Departments</h1>
      <p className="mt-1 text-sm text-slate-500">
        Each Department has at most one Head of Department (HOD) — the functional authority for that
        department&apos;s work. One person may head more than one department. KPI lists are configured
        per staff role under Admin → Staff Roles &amp; KPIs.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="mt-6">
        <form action={createDepartmentAction} className="flex gap-2">
          <input
            name="name"
            placeholder="New department name"
            required
            className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
          />
          <Button type="submit">Create department</Button>
        </form>
      </section>

      <section className="mt-6 space-y-3">
        {departments.map((department) => (
          <Card key={department.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-[#16213e]">{department.name}</p>
                  {!department.active && <Badge variant="neutral">Inactive</Badge>}
                  {department.kind && <Badge variant="neutral">{KIND_LABEL[department.kind]}</Badge>}
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {department._count.users} active staff &middot; {department.projects.length} active project(s) &middot; HOD: {department.hod?.fullName ?? "not set"}
                </p>
              </div>
              <form action={deleteDepartmentAction}>
                <input type="hidden" name="departmentId" value={department.id} />
                <button
                  type="submit"
                  className="text-xs font-medium text-rose-600 hover:text-rose-800"
                  title={
                    department._count.users > 0
                      ? "Reassign users off this department before deleting"
                      : undefined
                  }
                >
                  Delete
                </button>
              </form>
            </div>

            <form action={updateDepartmentAction} className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <input type="hidden" name="departmentId" value={department.id} />
              <label className="text-xs text-slate-500">Head of Department
                <select name="hodId" defaultValue={department.hodId ?? ""} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  <option value="">Not set</option>
                  {activeUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-500">Kind
                <select name="kind" defaultValue={department.kind ?? ""} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  <option value="">Unclassified</option>
                  <option value="DEVELOPMENT">Development</option>
                  <option value="PMO">PMO</option>
                  <option value="SHARED_FUNCTION">Shared Function</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-500">
                <input type="checkbox" name="active" defaultChecked={department.active} />
                Active
              </label>
              <Button type="submit" variant="secondary">Save</Button>
            </form>
          </Card>
        ))}
        {departments.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No departments yet.</p>
          </Card>
        )}
      </section>
    </div>
  );
}
