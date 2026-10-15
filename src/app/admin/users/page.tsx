import Link from "next/link";
import { requireAnyCapability, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  bulkUpdateUsersAction,
  deactivateUserAction,
  reactivateUserAction,
  suspendUserAction,
  unsuspendUserAction,
  updateSuperAdminAccessAction,
} from "./actions";
import { buttonClass } from "@/components/ui/buttonStyles";
import UsersListClient from "@/components/UsersListClient";
import { requiresProject } from "@/lib/projectRequirement";
import PageHeader from "@/components/screen/PageHeader";
import { getUnitOptions } from "@/lib/units";

const CURRENT_ASSIGNMENT_STATUSES = ["ACTIVE", "PLANNED", "RELEASE_SCHEDULED"] as const;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; passwordReset?: string; profileUpdated?: string; notice?: string }>;
}) {
  const currentUser = await requireAnyCapability([
    "canManageUsers",
    "canSuspendUsers",
    "canResetPasswords",
    "canManageAdminRoles",
  ]);
  const { error, passwordReset, profileUpdated, notice } = await searchParams;

  const [users, departments, roles, adminRoles, projectCounts, allocations, units] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        username: true,
        email: true,
        phoneNumber: true,
        profileImageMimeType: true,
        isAdmin: true,
        isSuperAdmin: true,
        isActive: true,
        isSuspended: true,
        roleId: true,
        jobTitle: true,
        employeeNo: true,
        departmentId: true,
        discipline: true,
        reportsToId: true,
        adminRoleId: true,
      },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, unitId: true } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.adminRole.findMany({ select: { id: true, name: true } }),
    prisma.projectResourceAssignment.groupBy({
      by: ["userId"],
      where: { status: { in: [...CURRENT_ASSIGNMENT_STATUSES] } },
      _count: { _all: true },
    }),
    prisma.projectResourceAssignment.groupBy({
      by: ["userId"],
      where: { status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, startDate: { lte: new Date() } },
      _sum: { allocationPercentage: true },
    }),
    getUnitOptions(),
  ]);

  const departmentsById = new Map(departments.map((d) => [d.id, d]));
  const rolesById = new Map(roles.map((r) => [r.id, r]));
  const adminRolesById = new Map(adminRoles.map((a) => [a.id, a.name]));
  const usersById = new Map(users.map((u) => [u.id, u]));
  const projectCountByUser = new Map(projectCounts.map((p) => [p.userId, p._count._all]));
  const allocationByUser = new Map(allocations.map((a) => [a.userId, a._sum.allocationPercentage ?? 0]));
  const unitsById = new Map(units.map((unit) => [unit.id, unit]));

  const userRows = users.map((u) => {
    const role = u.roleId ? rolesById.get(u.roleId) : undefined;
    return {
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      email: u.email,
      phoneNumber: u.phoneNumber,
      profileImageMimeType: u.profileImageMimeType,
      isAdmin: u.isAdmin,
      isSuperAdmin: u.isSuperAdmin,
      isActive: u.isActive,
      isSuspended: u.isSuspended,
      roleId: u.roleId,
      roleName: role?.name ?? null,
      isTopOfHierarchy: role?.isTopOfHierarchy ?? false,
      jobTitle: u.jobTitle,
      employeeNo: u.employeeNo,
      requiresProject: requiresProject(u.departmentId ? unitsById.get(departmentsById.get(u.departmentId)?.unitId ?? -1)?.name : null),
      departmentId: u.departmentId,
      discipline: u.discipline,
      departmentName: u.departmentId ? departmentsById.get(u.departmentId)?.name ?? null : null,
      unitId: u.departmentId ? departmentsById.get(u.departmentId)?.unitId ?? null : null,
      unitName: unitsById.get(u.departmentId ? departmentsById.get(u.departmentId)?.unitId ?? -1 : -1)?.name ?? null,
      unitTone: unitsById.get(u.departmentId ? departmentsById.get(u.departmentId)?.unitId ?? -1 : -1)?.tone ?? "gray",
      allocation: allocationByUser.get(u.id) ?? 0,
      reportsToId: u.reportsToId,
      reportsToName: u.reportsToId ? usersById.get(u.reportsToId)?.fullName ?? null : null,
      currentProjectCount: projectCountByUser.get(u.id) ?? 0,
      adminRoleName: u.adminRoleId ? adminRolesById.get(u.adminRoleId) ?? null : null,
    };
  });

  const capabilities = {
    canManageUsers: hasCapability(currentUser, "canManageUsers"),
    canSuspendUsers: hasCapability(currentUser, "canSuspendUsers"),
    canResetPasswords: hasCapability(currentUser, "canResetPasswords"),
    canManageAdminRoles: hasCapability(currentUser, "canManageAdminRoles"),
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader title="People" subtitle="Everyone in XOne. Filter by unit and department, then click a person for their full page.">
        {capabilities.canManageUsers && (
          <>
            <Link href="/admin/users/import" className={buttonClass({ variant: "secondary" })}>
              Import CSV
            </Link>
            <Link href="/admin/users/new" className={buttonClass({})}>
              Add user
            </Link>
          </>
        )}
      </PageHeader>

      {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
      {passwordReset && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Password reset.</div>}
      {profileUpdated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Profile updated.</div>}

      <div className="mt-6">
        <UsersListClient
          users={userRows}
          roles={roles}
          departments={departments}
          units={units}
          capabilities={capabilities}
          updateSuperAdminAccessAction={updateSuperAdminAccessAction}
          deactivateUserAction={deactivateUserAction}
          reactivateUserAction={reactivateUserAction}
          suspendUserAction={suspendUserAction}
          unsuspendUserAction={unsuspendUserAction}
          bulkUpdateUsersAction={bulkUpdateUsersAction}
        />
      </div>
    </div>
  );
}
