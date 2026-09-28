import { requireAnyCapability, hasCapability } from "@/lib/auth";
import { DISCIPLINES } from "@/lib/discipline";
import { prisma } from "@/lib/prisma";
import {
  createUserAction,
  deactivateUserAction,
  reactivateUserAction,
  resetPasswordAction,
  suspendUserAction,
  unsuspendUserAction,
  updateSuperAdminAccessAction,
  updateUserAdminRoleAction,
  updateUserAction,
  updateUserProfileAction,
} from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";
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

  const [users, departments, roles, adminRoles] = await Promise.all([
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
    prisma.adminRole.findMany({ orderBy: { name: "asc" } }),
  ]);

  const usersById = new Map(users.map((u) => [u.id, u]));
  const departmentsById = new Map(departments.map((d) => [d.id, d]));
  const rolesById = new Map(roles.map((r) => [r.id, r]));
  const adminRolesById = new Map(adminRoles.map((r) => [r.id, r]));
  const activeManagerCandidates = users
    .filter((u) => u.isActive && u.roleId !== null)
    .map((u) => ({ id: u.id, fullName: u.fullName }));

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
    reportsToId: u.reportsToId,
    reportsToName: u.reportsToId ? usersById.get(u.reportsToId)?.fullName ?? null : null,
    adminRoleId: u.adminRoleId,
    adminRoleName: u.adminRoleId ? adminRolesById.get(u.adminRoleId)?.name ?? null : null,
  }));

  const departmentOptions = departments.map((d) => ({ value: String(d.id), label: d.name }));
  const roleOptionsForAdd = roles.map((role) => ({
    value: String(role.id),
    label: role.name + (role.isTopOfHierarchy ? " (no manager)" : ""),
  }));
  const adminRoleOptions = adminRoles.map((r) => ({ value: String(r.id), label: r.name }));

  const capabilities = {
    canManageUsers: hasCapability(currentUser, "canManageUsers"),
    canSuspendUsers: hasCapability(currentUser, "canSuspendUsers"),
    canResetPasswords: hasCapability(currentUser, "canResetPasswords"),
    canManageAdminRoles: hasCapability(currentUser, "canManageAdminRoles"),
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Users &amp; hierarchy</h1>
      <p className="mt-1 text-sm text-slate-500">
        Add users, change staff role/department/manager, or remove someone from the org.
      </p>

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

      {capabilities.canManageUsers && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-[#16213e]">Add user</h2>
          <Card className="mt-3">
            <form action={createUserAction} className="grid grid-cols-2 gap-3 md:grid-cols-6">
              <input
                name="fullName"
                placeholder="Full name"
                required
                className="col-span-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <input
                name="username"
                placeholder="Username"
                required
                className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <input
                name="email"
                type="email"
                placeholder="Email (optional)"
                className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <input
                name="password"
                type="password"
                placeholder="Password"
                required
                minLength={8}
                className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <SearchableSelect name="roleId" placeholder="Staff role (Level — admin-only visibility)" options={roleOptionsForAdd} />
              <input
                name="jobTitle"
                placeholder="Job title (shown to everyone, e.g. Sr Software Engineer)"
                className="rounded-full border border-slate-200 px-3 py-1.5 text-sm"
              />
              <SearchableSelect name="discipline" placeholder="Discipline" emptyOptionLabel="(none)" options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} />
              <SearchableSelect name="departmentId" placeholder="Department (optional)" options={departmentOptions} />
              <SearchableSelect
                name="reportsToId"
                className="col-span-2 md:col-span-1"
                placeholder="Reports to"
                emptyOptionLabel="(blank if top of hierarchy)"
                options={activeManagerCandidates.map((u) => ({ value: String(u.id), label: u.fullName }))}
              />
              <Button type="submit" className="col-span-2 justify-center md:col-span-1">
                Add
              </Button>
            </form>
          </Card>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-[#16213e]">
          All users
        </h2>

        <div className="mt-3">
          <UsersListClient
            users={userRows}
            roles={roles}
            departments={departments}
            adminRoleOptions={adminRoleOptions}
            managerCandidates={activeManagerCandidates}
            capabilities={capabilities}
            updateUserAction={updateUserAction}
            updateSuperAdminAccessAction={updateSuperAdminAccessAction}
            updateUserAdminRoleAction={updateUserAdminRoleAction}
            deactivateUserAction={deactivateUserAction}
            reactivateUserAction={reactivateUserAction}
            suspendUserAction={suspendUserAction}
            unsuspendUserAction={unsuspendUserAction}
            resetPasswordAction={resetPasswordAction}
            updateUserProfileAction={updateUserProfileAction}
          />
        </div>
      </section>
    </div>
  );
}
