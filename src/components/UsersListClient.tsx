"use client";

import { useMemo, useState } from "react";
import { DISCIPLINES, disciplineLabel } from "@/lib/discipline";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import SearchableSelect from "@/components/ui/SearchableSelect";
import Toggle from "@/components/ui/Toggle";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import { avatarUrl } from "@/lib/avatarUrl";

export interface UserRow {
  id: number;
  fullName: string;
  username: string;
  email: string | null;
  phoneNumber: string | null;
  profileImageMimeType: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isActive: boolean;
  isSuspended: boolean;
  roleId: number | null;
  roleName: string | null;
  jobTitle: string | null;
  departmentId: number | null;
  departmentName: string | null;
  discipline: string | null;
  reportsToId: number | null;
  reportsToName: string | null;
  adminRoleId: number | null;
  adminRoleName: string | null;
}

interface Option {
  id: number;
  name: string;
}

export interface UserManagementCapabilities {
  canManageUsers: boolean;
  canSuspendUsers: boolean;
  canResetPasswords: boolean;
  canManageAdminRoles: boolean;
}

type StatusTab = "active" | "suspended" | "removed";

export default function UsersListClient({
  users,
  roles,
  departments,
  adminRoleOptions,
  managerCandidates,
  capabilities,
  updateUserAction,
  updateSuperAdminAccessAction,
  updateUserAdminRoleAction,
  deactivateUserAction,
  reactivateUserAction,
  suspendUserAction,
  unsuspendUserAction,
  resetPasswordAction,
  updateUserProfileAction,
}: {
  users: UserRow[];
  roles: Option[];
  departments: Option[];
  adminRoleOptions: { value: string; label: string }[];
  managerCandidates: { id: number; fullName: string }[];
  capabilities: UserManagementCapabilities;
  updateUserAction: (formData: FormData) => void;
  updateSuperAdminAccessAction: (formData: FormData) => void;
  updateUserAdminRoleAction: (formData: FormData) => void;
  deactivateUserAction: (formData: FormData) => void;
  reactivateUserAction: (formData: FormData) => void;
  suspendUserAction: (formData: FormData) => void;
  unsuspendUserAction: (formData: FormData) => void;
  resetPasswordAction: (formData: FormData) => void;
  updateUserProfileAction: (formData: FormData) => void;
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  const [statusTab, setStatusTab] = useState<StatusTab>("active");

  const roleOptionsPlain = roles.map((r) => ({ value: String(r.id), label: r.name }));
  const departmentOptions = departments.map((d) => ({ value: String(d.id), label: d.name }));

  const activeCount = users.filter((u) => u.isActive && !u.isSuspended).length;
  const suspendedCount = users.filter((u) => u.isActive && u.isSuspended).length;
  const removedCount = users.filter((u) => !u.isActive).length;
  const tabCounts: Record<StatusTab, number> = {
    active: activeCount,
    suspended: suspendedCount,
    removed: removedCount,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusTab === "active" && (!u.isActive || u.isSuspended)) return false;
      if (statusTab === "suspended" && (!u.isActive || !u.isSuspended)) return false;
      if (statusTab === "removed" && u.isActive) return false;
      if (roleFilter && String(u.roleId) !== roleFilter) return false;
      if (departmentFilter && String(u.departmentId) !== departmentFilter) return false;
      if (disciplineFilter && u.discipline !== disciplineFilter) return false;
      if (q) {
        const haystack = `${u.fullName} ${u.username} ${u.email ?? ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, departmentFilter, disciplineFilter, statusTab]);

  return (
    <div>
      <div className="flex w-fit items-center gap-1.5 rounded-full bg-slate-100 p-1">
        {(
          [
            ["active", "Active"],
            ["suspended", "Suspended"],
            ["removed", "Deactivated"],
          ] as [StatusTab, string][]
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusTab(tab)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              statusTab === tab ? "bg-white text-[#16213e] shadow-sm" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {label} ({tabCounts[tab]})
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, username, or email…"
          className="min-w-[14rem] flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
        />
        <SearchableSelect
          value={roleFilter}
          onChange={setRoleFilter}
          placeholder="All staff roles"
          className="w-44"
          options={[{ value: "", label: "All staff roles" }, ...roleOptionsPlain]}
        />
        <SearchableSelect
          value={departmentFilter}
          onChange={setDepartmentFilter}
          placeholder="All departments"
          className="w-44"
          options={[{ value: "", label: "All departments" }, ...departmentOptions]}
        />
        <SearchableSelect
          value={disciplineFilter}
          onChange={setDisciplineFilter}
          placeholder="All disciplines"
          className="w-44"
          options={[{ value: "", label: "All disciplines" }, ...DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))]}
        />
      </div>

      <p className="mt-3 text-xs text-slate-400">
        Showing {filtered.length} of {tabCounts[statusTab]}
      </p>

      <div className="mt-3 space-y-3">
        {filtered.map((u) => {
          const isSuperAdmin = u.isSuperAdmin;
          const removed = !u.isActive;
          const formId = `edit-${u.id}`;

          return (
            <Card key={u.id} className={removed ? "opacity-60" : ""}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Avatar name={u.fullName} size={32} imageUrl={avatarUrl(u)} />
                  <div>
                    <p className="text-sm font-medium text-[#16213e]">{u.fullName}</p>
                    <p className="text-xs text-slate-400">@{u.username}</p>
                  </div>
                </div>
                <Badge variant={removed ? "neutral" : u.isSuspended ? "warning" : "success"}>
                  {removed ? "Removed" : u.isSuspended ? "Suspended" : "Active"}
                </Badge>
              </div>

              {removed ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
                  <span>
                    {u.roleName ?? "Super Admin"}
                    {u.discipline ? ` · ${disciplineLabel(u.discipline)}` : ""}
                    {" · "}
                    {u.departmentName ?? "—"}
                    {u.reportsToName && <> {" · Reported to "}{u.reportsToName}</>}
                  </span>
                  {capabilities.canManageUsers && (
                    <form action={reactivateUserAction}>
                      <input type="hidden" name="userId" value={u.id} />
                      <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">
                        Reactivate
                      </button>
                    </form>
                  )}
                </div>
              ) : isSuperAdmin ? (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {capabilities.canManageAdminRoles && (
                      <AdminAccessToggle
                        userId={u.id}
                        isAdmin={u.isAdmin}
                        updateSuperAdminAccessAction={updateSuperAdminAccessAction}
                        label="Super Admin"
                      />
                    )}
                    {capabilities.canManageUsers && (
                      <ProfileEditControl user={u} updateUserProfileAction={updateUserProfileAction} />
                    )}
                    {capabilities.canResetPasswords && (
                      <ResetPasswordControl userId={u.id} resetPasswordAction={resetPasswordAction} />
                    )}
                    {capabilities.canSuspendUsers && (
                      <SuspendControl
                        userId={u.id}
                        isSuspended={u.isSuspended}
                        suspendUserAction={suspendUserAction}
                        unsuspendUserAction={unsuspendUserAction}
                      />
                    )}
                    {capabilities.canManageUsers && (
                      <RemoveControl userId={u.id} fullName={u.fullName} deactivateUserAction={deactivateUserAction} />
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {capabilities.canManageUsers && (
                    <>
                      <form id={formId} action={updateUserAction}>
                        <input type="hidden" name="userId" value={u.id} />
                      </form>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                        <div>
                          <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            Job title
                          </label>
                          <input
                            form={formId}
                            name="jobTitle"
                            defaultValue={u.jobTitle ?? ""}
                            placeholder="Shown to everyone"
                            className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            Discipline
                          </label>
                          <SearchableSelect
                            form={formId}
                            name="discipline"
                            defaultValue={u.discipline ?? ""}
                            emptyOptionLabel="(none)"
                            options={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))}
                            className="mt-1"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            Staff role (Level — admin-only)
                          </label>
                          <SearchableSelect
                            form={formId}
                            name="roleId"
                            defaultValue={String(u.roleId ?? "")}
                            options={roleOptionsPlain}
                            className="mt-1"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            Department
                          </label>
                          <SearchableSelect
                            form={formId}
                            name="departmentId"
                            defaultValue={String(u.departmentId ?? "")}
                            options={departmentOptions}
                            className="mt-1"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                            Reports to
                          </label>
                          <SearchableSelect
                            form={formId}
                            name="reportsToId"
                            defaultValue={String(u.reportsToId ?? "")}
                            emptyOptionLabel="(none — top of hierarchy)"
                            options={managerCandidates
                              .filter((m) => m.id !== u.id)
                              .map((m) => ({ value: String(m.id), label: m.fullName }))}
                            className="mt-1"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {capabilities.canManageUsers && (
                      <button form={formId} type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
                        Save
                      </button>
                    )}
                    {capabilities.canManageAdminRoles && (
                      <AdminRoleControl
                        userId={u.id}
                        adminRoleId={u.adminRoleId}
                        adminRoleOptions={adminRoleOptions}
                        updateUserAdminRoleAction={updateUserAdminRoleAction}
                      />
                    )}
                    {capabilities.canManageUsers && (
                      <ProfileEditControl user={u} updateUserProfileAction={updateUserProfileAction} />
                    )}
                    {capabilities.canResetPasswords && (
                      <ResetPasswordControl userId={u.id} resetPasswordAction={resetPasswordAction} />
                    )}
                    {capabilities.canSuspendUsers && (
                      <SuspendControl
                        userId={u.id}
                        isSuspended={u.isSuspended}
                        suspendUserAction={suspendUserAction}
                        unsuspendUserAction={unsuspendUserAction}
                      />
                    )}
                    {capabilities.canManageUsers && (
                      <RemoveControl userId={u.id} fullName={u.fullName} deactivateUserAction={deactivateUserAction} />
                    )}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No users match your search/filters.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function AdminAccessToggle({
  userId,
  isAdmin,
  updateSuperAdminAccessAction,
  label,
}: {
  userId: number;
  isAdmin: boolean;
  updateSuperAdminAccessAction: (formData: FormData) => void;
  label: string;
}) {
  return (
    <form action={updateSuperAdminAccessAction} className="contents">
      <input type="hidden" name="userId" value={userId} />
      <Toggle
        name="isAdmin"
        defaultChecked={isAdmin}
        label={label}
        onChange={(_, e) => e.currentTarget.form?.requestSubmit()}
      />
    </form>
  );
}

function AdminRoleControl({
   userId,
   adminRoleId,
   adminRoleOptions,
   updateUserAdminRoleAction,
}: {
   userId: number;
   adminRoleId: number | null;
   adminRoleOptions: { value: string; label: string }[];
   updateUserAdminRoleAction: (formData: FormData) => void;
}) {
   return (
      <form action={updateUserAdminRoleAction} className="flex items-center gap-1.5">
         <input type="hidden" name="userId" value={userId} />
         <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Admin role</span>
         <SearchableSelect
            name="adminRoleId"
            defaultValue={adminRoleId ? String(adminRoleId) : ""}
            emptyOptionLabel="No admin access"
            options={adminRoleOptions}
            className="w-40"
         />
         <button type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
            Save
         </button>
      </form>
   );
}

function SuspendControl({
  userId,
  isSuspended,
  suspendUserAction,
  unsuspendUserAction,
}: {
  userId: number;
  isSuspended: boolean;
  suspendUserAction: (formData: FormData) => void;
  unsuspendUserAction: (formData: FormData) => void;
}) {
  if (isSuspended) {
    return (
      <form action={unsuspendUserAction}>
        <input type="hidden" name="userId" value={userId} />
        <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">
          Unsuspend
        </button>
      </form>
    );
  }

  return (
    <form action={suspendUserAction}>
      <input type="hidden" name="userId" value={userId} />
      <ConfirmSubmitButton
        confirmMessage="Suspend this account? They won't be able to log in until you unsuspend them — this is reversible at any time."
        className="text-xs font-medium text-amber-600 hover:text-amber-800"
      >
        Suspend
      </ConfirmSubmitButton>
    </form>
  );
}

function RemoveControl({
  userId,
  fullName,
  deactivateUserAction,
}: {
  userId: number;
  fullName: string;
  deactivateUserAction: (formData: FormData) => void;
}) {
  return (
    <form action={deactivateUserAction}>
      <input type="hidden" name="userId" value={userId} />
      <ConfirmSubmitButton
        confirmMessage={`Remove ${fullName}? They'll be deactivated and hidden from the active roster. You can reactivate them later from the Deactivated tab.`}
        className="text-xs font-medium text-rose-600 hover:text-rose-800"
      >
        Remove
      </ConfirmSubmitButton>
    </form>
  );
}

function ProfileEditControl({
  user,
  updateUserProfileAction,
}: {
  user: { id: number; email: string | null; phoneNumber: string | null; profileImageMimeType: string | null };
  updateUserProfileAction: (formData: FormData) => void;
}) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Edit profile
      </summary>
      <form
        action={updateUserProfileAction}
        className="mt-2 flex w-56 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={user.id} />
        <input
          name="email"
          type="email"
          placeholder="Email address"
          defaultValue={user.email ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="phoneNumber"
          type="tel"
          placeholder="Phone number"
          defaultValue={user.phoneNumber ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="text-[11px] text-slate-500"
        />
        {user.profileImageMimeType && (
          <Toggle name="removeImage" label={<span className="text-[11px]">Remove current picture</span>} />
        )}
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Save profile
        </button>
      </form>
    </details>
  );
}

function ResetPasswordControl({
  userId,
  resetPasswordAction,
}: {
  userId: number;
  resetPasswordAction: (formData: FormData) => void;
}) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Reset password
      </summary>
      <form
        action={resetPasswordAction}
        className="mt-2 flex w-48 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={userId} />
        <input
          name="password"
          type="password"
          placeholder="New password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="confirmPassword"
          type="password"
          placeholder="Confirm password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Set password
        </button>
      </form>
    </details>
  );
}
