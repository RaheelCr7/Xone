import Link from "next/link";
import { requireAnyCapability, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  deactivateUserAction,
  reactivateUserAction,
  suspendUserAction,
  unsuspendUserAction,
  updateSuperAdminAccessAction,
} from "./actions";
import Button from "@/components/ui/Button";
import UsersListClient from "@/components/UsersListClient";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; passwordReset?: string; profileUpdated?: string }>;
}) {
  const currentUser = await requireAnyCapability([
    "canManageUsers",
    "canSuspendUsers",
    "canResetPasswords",
    "canManageAdminRoles",
  ]);
  const { error, passwordReset, profileUpdated } = await searchParams;

  const [users, departments, roles] = await Promise.all([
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
        departmentId: true,
        discipline: true,
        reportsToId: true,
        adminRoleId: true,
      },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
  ]);

  const departmentsById = new Map(departments.map((d) => [d.id, d]));
  const rolesById = new Map(roles.map((r) => [r.id, r]));

  const userRows = users.map((u) => ({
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
    roleName: u.roleId ? rolesById.get(u.roleId)?.name ?? null : null,
    jobTitle: u.jobTitle,
    departmentId: u.departmentId,
    discipline: u.discipline,
    departmentName: u.departmentId ? departmentsById.get(u.departmentId)?.name ?? null : null,
  }));

  const capabilities = {
    canManageUsers: hasCapability(currentUser, "canManageUsers"),
    canSuspendUsers: hasCapability(currentUser, "canSuspendUsers"),
    canResetPasswords: hasCapability(currentUser, "canResetPasswords"),
    canManageAdminRoles: hasCapability(currentUser, "canManageAdminRoles"),
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-[#16213e]">User Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Click anyone to see their KPIs, assigned projects, and full account controls.
          </p>
        </div>
        {capabilities.canManageUsers && (
          <Link href="/admin/users/new">
            <Button type="button">Add user</Button>
          </Link>
        )}
      </div>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {passwordReset && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Password reset.
        </div>
      )}
      {profileUpdated && (
        <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          Profile updated.
        </div>
      )}

      <div className="mt-6">
        <UsersListClient
          users={userRows}
          roles={roles}
          departments={departments}
          capabilities={capabilities}
          updateSuperAdminAccessAction={updateSuperAdminAccessAction}
          deactivateUserAction={deactivateUserAction}
          reactivateUserAction={reactivateUserAction}
          suspendUserAction={suspendUserAction}
          unsuspendUserAction={unsuspendUserAction}
        />
      </div>
    </div>
  );
}
