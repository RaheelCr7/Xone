import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { createRoleAction, deleteRoleAction, updateRoleAction } from "./actions";
import RolesManager from "@/components/RolesManager";

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; role?: string; new?: string; saved?: string }>;
}) {
  await requireCapability("canManageStaffRoles");
  const { error, role: roleParam, new: newParam, saved } = await searchParams;

  const [roleRows, departments] = await Promise.all([
    prisma.role.findMany({
      select: {
        id: true,
        name: true,
        isTopOfHierarchy: true,
        warningPolicyApplies: true,
        notificationsEnabled: true,
        departmentId: true,
        _count: { select: { users: { where: { isActive: true } }, kpis: true } },
      },
      orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const roles = roleRows.map(({ _count, ...role }) => ({ ...role, users: _count.users, kpis: _count.kpis }));
  const initialRoleId = roles.find((r) => String(r.id) === roleParam)?.id ?? roles[0]?.id ?? null;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Staff Roles</h1>
      <p className="mt-1 text-sm text-slate-500">
        The levels people hold, like Developer or Team Lead. Pick one to edit it. KPI lists, templates and review periods live on{" "}
        <Link href="/admin/kpis" className="font-medium text-primary hover:underline">KPIs &amp; Reviews</Link>.
      </p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <RolesManager
        roles={roles}
        departments={departments}
        initialRoleId={initialRoleId}
        startAdding={newParam === "1"}
        saved={saved === "1"}
        createAction={createRoleAction}
        updateAction={updateRoleAction}
        deleteAction={deleteRoleAction}
      />
    </div>
  );
}
