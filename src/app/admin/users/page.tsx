import { CAPABILITY_KEYS } from "@/lib/capabilities";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { sortStaffRoles } from "@/lib/staffRoleHierarchy";
import Link from "next/link";
import { getAllocationByUser } from "@/lib/resource/public";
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

  const [users, departments, roles, allocation, units] = await Promise.all([
    withAutomaticRelations(prisma.user.findMany({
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
    })),
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, kind: true, unitId: true } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    getAllocationByUser(CURRENT_ASSIGNMENT_STATUSES),
    getUnitOptions(),
  ]);

  const departmentsById = new Map(departments.map((d) => [d.id, d]));
  const rolesById = new Map(roles.map((r) => [r.id, r]));
  const usersById = new Map(users.map((u) => [u.id, u]));
  const { projectCountByUser, allocationByUser } = allocation;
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
      requiresProject: requiresProject(u.departmentId ? departmentsById.get(u.departmentId)?.name : null, u.departmentId ? departmentsById.get(u.departmentId)?.kind : null),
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
      adminRoleName: role && CAPABILITY_KEYS.some(key => role[key]) ? role.name : null,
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
      <PageHeader title="Employee Management" subtitle="Find employees by department and open their profiles to manage employment details and access.">
        {capabilities.canManageUsers && (
          <>
            <Link href="/admin/users/import" className={buttonClass({ variant: "secondary" })}>
              Import CSV
            </Link>
            <Link href="/admin/users/new" className={buttonClass({})}>
              Add employee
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
          roles={sortStaffRoles(roles)}
          departments={departments}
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
