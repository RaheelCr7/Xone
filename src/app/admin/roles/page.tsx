import { CAPABILITY_KEYS } from "@/lib/capabilities";
import { SCORING_ENABLED } from "@/lib/features";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { createRoleAction, deleteRoleAction, updateRoleAction, assignStaffRoleAction } from "./actions";
import RolesManager from "@/components/RolesManager";
import { sortStaffRoles } from "@/lib/staffRoleHierarchy";

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; role?: string; new?: string; saved?: string }>;
}) {
  await requireCapability("canManageStaffRoles");
  const { error, role: roleParam, new: newParam, saved } = await searchParams;

  const [roleRows, departments, employees] = await Promise.all([
    prisma.role.findMany({
      select: {
        ...Object.fromEntries(CAPABILITY_KEYS.map(key => [key, true])) as Record<typeof CAPABILITY_KEYS[number], true>,
        id: true,
        name: true,
        hierarchyOrder: true,
        isTopOfHierarchy: true,
        warningPolicyApplies: true,
        notificationsEnabled: true,
        departmentId: true,
        users: { select: { id: true, fullName: true, isActive: true, isSuspended: true, department: { select: { id: true, name: true } } }, orderBy: { fullName: "asc" } },
        _count: { select: { users: true, kpis: true } },
      },
      orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true, isSuspended: false, isSuperAdmin: false, roleId: { not: null } }, select: { id: true, fullName: true, roleId: true, role: { select: { name: true } }, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
  ]);
  const roles = sortStaffRoles(roleRows.map(({ _count, users: members, ...role }) => {
    const usage = new Map<number, { id: number; name: string; people: number }>();
    for (const member of members) if (member.isActive && !member.isSuspended && member.department) { const department = usage.get(member.department.id) ?? { ...member.department, people: 0 }; department.people++; usage.set(department.id, department); }
    return { ...role, capabilities: CAPABILITY_KEYS.filter(key => role[key]), members: members.map(person => ({ id: person.id, fullName: person.fullName, department: person.department?.name ?? "No department", isActive: person.isActive, isSuspended: person.isSuspended })), users: _count.users, kpis: _count.kpis, departmentsUsed: [...usage.values()] };
  }));
  const initialRoleId = roles.find((r) => String(r.id) === roleParam)?.id ?? roles.find(role => role.users > 0)?.id ?? roles[0]?.id ?? null;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Employee Roles</h1>
      <p className="mt-1 text-sm text-slate-500">
        Manage employee roles and their permissions in one place. Each role can be used across all departments.{SCORING_ENABLED && <> KPI lists, templates and review periods live on <Link href="/admin/kpis" className="font-medium text-primary hover:underline">KPIs &amp; Reviews</Link>.</>}
      </p>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <RolesManager
        roles={roles}
        assignAction={assignStaffRoleAction}
        employees={employees.map(person => ({ id: person.id, fullName: person.fullName, roleId: person.roleId, staffRole: person.role?.name ?? "Not assigned", department: person.department?.name ?? "No department" }))}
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
