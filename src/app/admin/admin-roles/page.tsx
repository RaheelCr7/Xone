import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CAPABILITY_KEYS } from "@/lib/capabilities";
import AdminRolesManager, { type RoleData } from "@/components/AdminRolesManager";
import { createAdminRoleAction, deleteAdminRoleAction, updateAdminRoleAction } from "./actions";

export default async function AdminRolesConfigPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; role?: string; saved?: string }>;
}) {
  await requireCapability("canManageAdminRoles");
  const { error, role, saved } = await searchParams;

  const adminRoles = await prisma.adminRole.findMany({
    include: { _count: { select: { users: { where: { isActive: true } } } } },
    orderBy: { name: "asc" },
  });

  const roles: RoleData[] = adminRoles.map((r) => ({
    id: r.id,
    name: r.name,
    userCount: r._count.users,
    capabilities: CAPABILITY_KEYS.filter((key) => r[key]),
  }));

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Admin roles</h1>
      <p className="mt-1 text-sm text-slate-500">
        Decide what each kind of admin can see and do. Assign roles to people from User Management. These are separate from
        staff roles, which drive KPI scoring. Changes apply the next time someone opens a page.
      </p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <AdminRolesManager
        roles={roles}
        initialRoleId={role ? Number(role) : null}
        saved={saved === "1"}
        createAction={createAdminRoleAction}
        updateAction={updateAdminRoleAction}
        deleteAction={deleteAdminRoleAction}
      />
    </div>
  );
}
