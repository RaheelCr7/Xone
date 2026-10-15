import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CAPABILITY_KEYS } from "@/lib/capabilities";
import AdminRolesManager, { type RoleData } from "@/components/AdminRolesManager";
import { createAdminRoleAction, deleteAdminRoleAction, updateAdminRoleAction } from "./actions";

/** How many names the "See who" list shows per role; the rest are summarised as "and N more". */
const PEOPLE_SHOWN = 12;

export default async function AdminRolesConfigPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; role?: string; saved?: string }>;
}) {
  await requireCapability("canManageAdminRoles");
  const { error, role, saved } = await searchParams;

  const [adminRoles, holders] = await Promise.all([
    prisma.adminRole.findMany({
      include: { _count: { select: { users: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { isActive: true, adminRoleId: { not: null } },
      select: { id: true, fullName: true, adminRoleId: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const peopleByRole = new Map<number, { id: number; fullName: string }[]>();
  for (const person of holders) {
    const list = peopleByRole.get(person.adminRoleId as number) ?? [];
    if (list.length < PEOPLE_SHOWN) list.push({ id: person.id, fullName: person.fullName });
    peopleByRole.set(person.adminRoleId as number, list);
  }

  const roles: RoleData[] = adminRoles
    .map((r) => ({
      id: r.id,
      name: r.name,
      userCount: r._count.users,
      people: peopleByRole.get(r.id) ?? [],
      capabilities: CAPABILITY_KEYS.filter((key) => r[key]),
    }))
    // Roles people actually hold first, biggest first; unused roles sink to the bottom.
    .sort((a, b) => (b.userCount > 0 ? 1 : 0) - (a.userCount > 0 ? 1 : 0) || b.userCount - a.userCount || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <AdminRolesManager
        roles={roles}
        initialRoleId={role ? Number(role) : null}
        saved={saved === "1"}
        error={error}
        createAction={createAdminRoleAction}
        updateAction={updateAdminRoleAction}
        deleteAction={deleteAdminRoleAction}
      />
    </div>
  );
}
