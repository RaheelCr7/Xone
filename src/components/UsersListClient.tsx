"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { AdminAccessToggle, SuspendControl, RemoveControl } from "@/components/UserAdminControls";
import { avatarUrl } from "@/lib/avatarUrl";
import { DISCIPLINES } from "@/lib/discipline";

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
  capabilities,
  updateSuperAdminAccessAction,
  deactivateUserAction,
  reactivateUserAction,
  suspendUserAction,
  unsuspendUserAction,
}: {
  users: UserRow[];
  roles: Option[];
  departments: Option[];
  capabilities: UserManagementCapabilities;
  updateSuperAdminAccessAction: (formData: FormData) => void;
  deactivateUserAction: (formData: FormData) => void;
  reactivateUserAction: (formData: FormData) => void;
  suspendUserAction: (formData: FormData) => void;
  unsuspendUserAction: (formData: FormData) => void;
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

          return (
            <Card key={u.id} className={removed ? "opacity-60" : ""}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href={`/admin/users/${u.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Avatar name={u.fullName} size={32} imageUrl={avatarUrl(u)} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#16213e] hover:text-sky-700">{u.fullName}</p>
                    <p className="truncate text-xs text-slate-400">{u.jobTitle ?? `@${u.username}`}</p>
                  </div>
                </Link>
                <Badge variant={removed ? "neutral" : u.isSuspended ? "warning" : "success"}>
                  {removed ? "Removed" : u.isSuspended ? "Suspended" : "Active"}
                </Badge>
              </div>

              {removed ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
                  <span>
                    {u.jobTitle ?? u.roleName ?? "Super Admin"}
                    {" · "}
                    {u.departmentName ?? "—"}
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
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                  {isSuperAdmin && capabilities.canManageAdminRoles && (
                    <AdminAccessToggle
                      userId={u.id}
                      isAdmin={u.isAdmin}
                      updateSuperAdminAccessAction={updateSuperAdminAccessAction}
                      label="Super Admin"
                    />
                  )}
                  <Link href={`/admin/users/${u.id}`} className="text-xs font-medium text-sky-600 hover:text-sky-800">
                    Manage →
                  </Link>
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
