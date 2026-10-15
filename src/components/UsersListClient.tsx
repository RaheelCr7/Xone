"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import SearchableSelect from "@/components/ui/SearchableSelect";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import { buttonClass } from "@/components/ui/buttonStyles";
import { avatarUrl } from "@/lib/avatarUrl";
import { DISCIPLINES } from "@/lib/discipline";
import { attentionFlags, needsAttention } from "@/lib/userAdminFlags";
import EntityTile from "@/components/screen/EntityTile";
import ActiveFilters from "@/components/screen/ActiveFilters";
import { chipClass } from "@/components/screen/chips";
import { useStoredChoice } from "@/lib/useStoredChoice";
import { toneOf } from "@/components/UnitsBits";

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
  isTopOfHierarchy: boolean;
  jobTitle: string | null;
  employeeNo: string | null;
  requiresProject: boolean;
  departmentId: number | null;
  departmentName: string | null;
  unitId: number | null;
  unitName: string | null;
  unitTone: string;
  allocation: number;
  discipline: string | null;
  reportsToId: number | null;
  reportsToName: string | null;
  currentProjectCount: number;
  adminRoleName: string | null;
}

interface Option {
  id: number;
  name: string;
}

interface DepartmentOption extends Option {
  unitId: number | null;
}

interface UnitOption extends Option {
  tone: string;
}

type SortKey = "name" | "department" | "unit" | "allocation";
const PAGE_SIZE = 24;
const VIEWS = ["table", "tiles"] as const;

export interface UserManagementCapabilities {
  canManageUsers: boolean;
  canSuspendUsers: boolean;
  canResetPasswords: boolean;
  canManageAdminRoles: boolean;
}

type Chip = "everyone" | "noReportingLine" | "noDepartment" | "notOnProject" | "admins" | "suspended" | "removed";

const CHIPS: { key: Chip; label: string }[] = [
  { key: "everyone", label: "Everyone" },
  { key: "noReportingLine", label: "No reporting line" },
  { key: "noDepartment", label: "No department" },
  { key: "notOnProject", label: "Not on a project" },
  { key: "admins", label: "Admins" },
  { key: "suspended", label: "Suspended" },
  { key: "removed", label: "Deactivated" },
];

const NOT_SET = <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Not set</span>;

function Stat({ label, value, tone, onClick, active }: { label: string; value: number; tone?: "warn"; onClick?: () => void; active?: boolean }) {
  const body = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone === "warn" && value > 0 ? "text-amber-600" : "text-ink"}`}>{value}</p>
    </>
  );
  const cls = `rounded-2xl bg-surface p-4 text-left shadow-[var(--shadow-card)] ${active ? "ring-2 ring-primary" : ""}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} transition hover:-translate-y-0.5`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export default function UsersListClient({
  users,
  roles,
  departments,
  units,
  capabilities,
  deactivateUserAction,
  reactivateUserAction,
  suspendUserAction,
  unsuspendUserAction,
  bulkUpdateUsersAction,
}: {
  users: UserRow[];
  roles: Option[];
  departments: DepartmentOption[];
  units: UnitOption[];
  capabilities: UserManagementCapabilities;
  updateSuperAdminAccessAction?: (formData: FormData) => void;
  deactivateUserAction: (formData: FormData) => void;
  reactivateUserAction: (formData: FormData) => void;
  suspendUserAction: (formData: FormData) => void;
  unsuspendUserAction: (formData: FormData) => void;
  bulkUpdateUsersAction: (formData: FormData) => void;
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [view, setView] = useStoredChoice<(typeof VIEWS)[number]>("xone-users-view", "table", VIEWS);
  const [chip, setChip] = useState<Chip>("everyone");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const flagged = useMemo(
    () =>
      new Map(
        users.map((u) => [
          u.id,
          attentionFlags({
            isActive: u.isActive,
            isSuspended: u.isSuspended,
            isTopOfHierarchy: u.isTopOfHierarchy || u.roleId === null,
            reportsToId: u.reportsToId,
            departmentId: u.departmentId,
            currentProjectCount: u.currentProjectCount,
            requiresProject: u.requiresProject,
          }),
        ]),
      ),
    [users],
  );

  const live = users.filter((u) => u.isActive);
  const activeCount = live.filter((u) => !u.isSuspended).length;
  const suspendedCount = live.filter((u) => u.isSuspended).length;
  const attentionCount = live.filter((u) => needsAttention(flagged.get(u.id)!)).length;
  const removedCount = users.length - live.length;

  const chipCounts: Record<Chip, number> = {
    everyone: live.length,
    noReportingLine: live.filter((u) => flagged.get(u.id)!.noReportingLine).length,
    noDepartment: live.filter((u) => flagged.get(u.id)!.noDepartment).length,
    notOnProject: live.filter((u) => flagged.get(u.id)!.notOnProject).length,
    admins: live.filter((u) => u.isAdmin || u.isSuperAdmin).length,
    suspended: suspendedCount,
    removed: removedCount,
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const f = flagged.get(u.id)!;
      if (chip === "removed") {
        if (u.isActive) return false;
      } else {
        if (!u.isActive) return false;
        if (chip === "noReportingLine" && !f.noReportingLine) return false;
        if (chip === "noDepartment" && !f.noDepartment) return false;
        if (chip === "notOnProject" && !f.notOnProject) return false;
        if (chip === "admins" && !(u.isAdmin || u.isSuperAdmin)) return false;
        if (chip === "suspended" && !u.isSuspended) return false;
      }
      if (roleFilter && String(u.roleId) !== roleFilter) return false;
      if (departmentFilter && String(u.departmentId) !== departmentFilter) return false;
      if (unitFilter && String(u.unitId) !== unitFilter) return false;
      if (disciplineFilter && u.discipline !== disciplineFilter) return false;
      if (q && !`${u.fullName} ${u.username} ${u.email ?? ""} ${u.jobTitle ?? ""} ${u.employeeNo ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, flagged, chip, search, roleFilter, departmentFilter, disciplineFilter, unitFilter]);

  const sorted = useMemo(() => {
    const keyOf = (u: UserRow) => (sortKey === "name" ? u.fullName : sortKey === "department" ? u.departmentName ?? "" : sortKey === "unit" ? u.unitName ?? "" : u.allocation);
    return [...filtered].sort((a, b) => {
      const x = keyOf(a);
      const y = keyOf(b);
      return (x > y ? 1 : x < y ? -1 : 0) * sortDir;
    });
  }, [filtered, sortKey, sortDir]);
  const page = sorted.slice(0, shown);

  function sortBy(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(1);
    }
  }
  const arrow = (key: SortKey) => (sortKey === key ? (sortDir === 1 ? " ↑" : " ↓") : "");

  const selectable = capabilities.canManageUsers || capabilities.canSuspendUsers;
  const visibleSelected = filtered.filter((u) => selected.has(u.id) && u.isActive);
  const allVisibleSelected = filtered.filter((u) => u.isActive).length > 0 && filtered.filter((u) => u.isActive).every((u) => selected.has(u.id));

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allVisibleSelected ? new Set() : new Set(filtered.filter((u) => u.isActive).map((u) => u.id)));
  }

  const departmentOptions = departments.map((d) => ({ value: String(d.id), label: d.name }));
  const filterDepartmentOptions = departments.filter((d) => !unitFilter || String(d.unitId) === unitFilter).map((d) => ({ value: String(d.id), label: d.name }));
  const activeFilters: { key: string; label: string }[] = [];
  if (unitFilter) activeFilters.push({ key: "unit", label: `Unit: ${units.find((u) => String(u.id) === unitFilter)?.name ?? ""}` });
  if (departmentFilter) activeFilters.push({ key: "department", label: `Department: ${departments.find((d) => String(d.id) === departmentFilter)?.name ?? ""}` });
  if (roleFilter) activeFilters.push({ key: "role", label: `Level: ${roles.find((r) => String(r.id) === roleFilter)?.name ?? ""}` });
  if (disciplineFilter) activeFilters.push({ key: "discipline", label: `Discipline: ${DISCIPLINES.find((d) => d.value === disciplineFilter)?.label ?? ""}` });
  if (search.trim()) activeFilters.push({ key: "search", label: `Search: ${search.trim()}` });
  function removeFilter(key: string) {
    setShown(PAGE_SIZE);
    if (key === "unit") {
      setUnitFilter("");
      setDepartmentFilter("");
    }
    if (key === "department") setDepartmentFilter("");
    if (key === "role") setRoleFilter("");
    if (key === "discipline") setDisciplineFilter("");
    if (key === "search") setSearch("");
  }
  function clearFilters() {
    setUnitFilter("");
    setDepartmentFilter("");
    setRoleFilter("");
    setDisciplineFilter("");
    setSearch("");
    setShown(PAGE_SIZE);
  }
  const managerOptions = live.map((u) => ({ value: String(u.id), label: u.fullName }));

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="People" value={live.length} onClick={() => setChip("everyone")} active={chip === "everyone"} />
        <Stat label="Active" value={activeCount} />
        <Stat label="Suspended" value={suspendedCount} onClick={() => setChip("suspended")} active={chip === "suspended"} />
        <Stat
          label="Need attention"
          value={attentionCount}
          tone="warn"
          onClick={() => setChip(chipCounts.noReportingLine > 0 ? "noReportingLine" : chipCounts.noDepartment > 0 ? "noDepartment" : "notOnProject")}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setChip(c.key)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
              chip === c.key ? "bg-primary text-on-primary" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {c.label} <span className="opacity-70">{chipCounts[c.key]}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setShown(PAGE_SIZE); }}
          placeholder="Search by name, username, email, job title or employee no…"
          className="min-w-[14rem] flex-1 rounded-full border border-slate-200 bg-surface px-4 py-2 text-sm shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
        />
        <SearchableSelect
          value={roleFilter}
          onChange={(value) => { setRoleFilter(value); setShown(PAGE_SIZE); }}
          placeholder="All levels"
          className="w-40"
          options={[{ value: "", label: "All levels" }, ...roles.map((r) => ({ value: String(r.id), label: r.name }))]}
        />
        <SearchableSelect
          value={departmentFilter}
          onChange={(value) => { setDepartmentFilter(value); setShown(PAGE_SIZE); }}
          placeholder="All departments"
          className="w-44"
          options={[{ value: "", label: unitFilter ? "All departments in unit" : "All departments" }, ...filterDepartmentOptions]}
        />
        <SearchableSelect
          value={disciplineFilter}
          onChange={(value) => { setDisciplineFilter(value); setShown(PAGE_SIZE); }}
          placeholder="All disciplines"
          className="w-40"
          options={[{ value: "", label: "All disciplines" }, ...DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))]}
        />
        <div className="ml-auto flex gap-1" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={chipClass(view === v)}>
              {v === "table" ? "Table" : "Tiles"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by unit">
        <span className="w-12 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unit</span>
        <button type="button" aria-pressed={unitFilter === ""} onClick={() => { setUnitFilter(""); setShown(PAGE_SIZE); }} className={chipClass(unitFilter === "")}>All units</button>
        {units.map((u) => (
          <button
            key={u.id}
            type="button"
            aria-pressed={unitFilter === String(u.id)}
            onClick={() => {
              setUnitFilter(String(u.id));
              setShown(PAGE_SIZE);
              const dept = departments.find((d) => String(d.id) === departmentFilter);
              if (dept && dept.unitId !== u.id) setDepartmentFilter("");
            }}
            className={chipClass(unitFilter === String(u.id))}
          >
            {u.name} ({live.filter((x) => x.unitId === u.id).length})
          </button>
        ))}
      </div>

      <div className="mt-2.5">
        <ActiveFilters filters={activeFilters} onRemove={removeFilter} onClearAll={clearFilters} shown={filtered.length} total={chipCounts[chip]} />
      </div>

      {selectable && visibleSelected.length > 0 && (
        <div className="sticky top-2 z-20 mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg" data-testid="bulk-bar">
          <span className="font-medium">{visibleSelected.length} selected</span>
          {capabilities.canManageUsers && (
            <>
              <form action={bulkUpdateUsersAction} className="flex items-center gap-1.5">
                <BulkFields ids={visibleSelected.map((u) => u.id)} op="department" />
                <SearchableSelect name="value" placeholder="Set department…" className="w-44 [&_input]:bg-white [&_input]:text-slate-800 [&_input]:placeholder:text-slate-500" options={departmentOptions} />
                <button type="submit" className={buttonClass({ variant: "secondary", size: "sm" })}>Apply</button>
              </form>
              <form action={bulkUpdateUsersAction} className="flex items-center gap-1.5">
                <BulkFields ids={visibleSelected.map((u) => u.id)} op="reportsTo" />
                <SearchableSelect name="value" placeholder="Set reports to…" className="w-44 [&_input]:bg-white [&_input]:text-slate-800 [&_input]:placeholder:text-slate-500" options={managerOptions} />
                <button type="submit" className={buttonClass({ variant: "secondary", size: "sm" })}>Apply</button>
              </form>
            </>
          )}
          {capabilities.canSuspendUsers && (
            <form action={bulkUpdateUsersAction}>
              <BulkFields ids={visibleSelected.map((u) => u.id)} op="suspend" />
              <ConfirmSubmitButton
                confirmMessage={`Suspend ${visibleSelected.length} ${visibleSelected.length === 1 ? "person" : "people"}? They can't log in until you unsuspend them.`}
                className={buttonClass({ variant: "danger", size: "sm" })}
              >
                Suspend
              </ConfirmSubmitButton>
            </form>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-xs text-slate-300 hover:text-white">
            Clear
          </button>
        </div>
      )}

      {view === "tiles" ? (
        <div className="stagger mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="users-tiles">
          {page.map((u) => (
            <EntityTile
              key={u.id}
              href={`/admin/users/${u.id}`}
              tone={toneOf(u.unitTone) ? u.unitTone : "gray"}
              title={u.fullName}
              subtitle={`${u.jobTitle ?? u.roleName ?? "No job title"}${u.departmentName ? ` · ${u.departmentName}` : ""}${u.employeeNo ? ` · ${u.employeeNo}` : ""}`}
              dimmed={!u.isActive || u.isSuspended}
              lead={<span className="truncate">{u.unitName ?? "No unit"}{u.isSuspended ? " · Suspended" : !u.isActive ? " · Deactivated" : ""}</span>}
              left={{ value: u.currentProjectCount, label: "projects" }}
              right={{ value: `${u.allocation}%`, label: "allocated" }}
              percent={u.allocation}
              percentLabel={u.reportsToName ? `Reports to ${u.reportsToName}` : "No reporting line"}
            />
          ))}
        </div>
      ) : (
      <Card className="mt-3 !p-0">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
              {selectable && (
                <th className="w-10 py-3 pl-4">
                  <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="Select all" />
                </th>
              )}
              <th className="px-4 py-3 font-medium"><button type="button" onClick={() => sortBy("name")} className="uppercase tracking-wide hover:text-ink">Person{arrow("name")}</button></th>
              <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("department")} className="uppercase tracking-wide hover:text-ink">Department{arrow("department")}</button></th>
              <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("unit")} className="uppercase tracking-wide hover:text-ink">Unit{arrow("unit")}</button></th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Reports to</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("allocation")} className="uppercase tracking-wide hover:text-ink">Projects{arrow("allocation")}</button></th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Access</th>
              <th className="w-24 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {page.map((u) => {
              const f = flagged.get(u.id)!;
              const removed = !u.isActive;
              return (
                <tr key={u.id} className={`border-b border-slate-50 last:border-0 hover:bg-slate-50/60 ${removed ? "opacity-60" : ""}`}>
                  {selectable && (
                    <td className="py-3 pl-4">
                      {!removed && (
                        <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} aria-label={`Select ${u.fullName}`} />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Link href={`/admin/users/${u.id}`} className="flex items-center gap-2.5">
                      <Avatar name={u.fullName} size={32} imageUrl={avatarUrl(u)} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink hover:text-primary">
                          {u.fullName}
                          {u.isSuspended && !removed && <Badge variant="warning" className="ml-2 !py-0.5">Suspended</Badge>}
                          {removed && <Badge className="ml-2 !py-0.5">Deactivated</Badge>}
                        </span>
                        <span className="block truncate text-xs text-slate-400">
                          {u.jobTitle ?? "No job title"}
                          {u.roleName && u.roleName !== u.jobTitle ? ` · ${u.roleName}` : u.isSuperAdmin ? " · Super Admin" : ""}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{u.departmentName ?? (f.noDepartment ? NOT_SET : <span className="text-slate-400">—</span>)}</td>
                  <td className="hidden px-4 py-3 md:table-cell">{u.unitName ?? <span className="text-slate-400">—</span>}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    {u.reportsToName ? (
                      <Link href={`/admin/users/${u.reportsToId}`} className="text-slate-700 hover:text-primary">{u.reportsToName}</Link>
                    ) : f.noReportingLine ? (
                      NOT_SET
                    ) : (
                      <span className="text-slate-400">{u.isTopOfHierarchy ? "Top of hierarchy" : "—"}</span>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    {u.currentProjectCount > 0 ? (
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-ink">{u.currentProjectCount}</span>
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${u.allocation}% allocated`}>
                          <span className="block h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, u.allocation)}%` }} />
                        </span>
                        <span className="text-xs text-slate-500">{u.allocation}%</span>
                      </span>
                    ) : f.notOnProject ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">None</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    {u.isSuperAdmin ? (
                      <Badge variant="warning">Super Admin</Badge>
                    ) : u.adminRoleName ? (
                      <Badge>{u.adminRoleName}</Badge>
                    ) : (
                      <span className="text-slate-400">Standard</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <details className="relative inline-block text-left">
                      <summary className={`${buttonClass({ variant: "outline", size: "sm" })} cursor-pointer list-none`}>Manage ▾</summary>
                      <div className="absolute right-0 z-30 mt-1 w-40 space-y-1 rounded-xl border border-slate-200 bg-surface p-2 shadow-lg">
                        <Link href={`/admin/users/${u.id}`} className="block rounded-lg px-2 py-1 text-xs font-medium text-ink hover:bg-slate-100">
                          Open person page
                        </Link>
                        {removed ? (
                          capabilities.canManageUsers && (
                            <form action={reactivateUserAction} className="rounded-lg px-2 py-1 hover:bg-slate-100">
                              <input type="hidden" name="userId" value={u.id} />
                              <button type="submit" className="text-xs font-medium text-sky-600">Reactivate</button>
                            </form>
                          )
                        ) : (
                          <>
                            {capabilities.canSuspendUsers && (
                              <div className="rounded-lg px-2 py-1 hover:bg-slate-100">
                                {u.isSuspended ? (
                                  <form action={unsuspendUserAction}>
                                    <input type="hidden" name="userId" value={u.id} />
                                    <button type="submit" className="text-xs font-medium text-sky-600">Unsuspend</button>
                                  </form>
                                ) : (
                                  <form action={suspendUserAction}>
                                    <input type="hidden" name="userId" value={u.id} />
                                    <ConfirmSubmitButton confirmMessage="Suspend this account? They won't be able to log in until you unsuspend them." className="text-xs font-medium text-amber-600">
                                      Suspend
                                    </ConfirmSubmitButton>
                                  </form>
                                )}
                              </div>
                            )}
                            {capabilities.canManageUsers && (
                              <form action={deactivateUserAction} className="rounded-lg px-2 py-1 hover:bg-slate-100">
                                <input type="hidden" name="userId" value={u.id} />
                                <ConfirmSubmitButton
                                  confirmMessage={`Remove ${u.fullName}? They'll be deactivated and hidden from the active roster. You can reactivate them from the Deactivated filter.`}
                                  className="text-xs font-medium text-rose-600"
                                >
                                  Remove
                                </ConfirmSubmitButton>
                              </form>
                            )}
                          </>
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="px-5 py-6 text-sm text-slate-400">No one matches these filters.</p>}
      </Card>
      )}
      {filtered.length === 0 && view === "tiles" && <p className="mt-3 rounded-2xl bg-surface px-5 py-6 text-sm text-slate-400">No one matches these filters.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
        <span>Showing {page.length} of {chipCounts[chip]}</span>
        {sorted.length > page.length && (
          <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className={buttonClass({ variant: "outline", size: "sm" })}>
            Show {Math.min(PAGE_SIZE, sorted.length - page.length)} more
          </button>
        )}
      </div>
    </div>
  );
}

function BulkFields({ ids, op }: { ids: number[]; op: string }) {
  return (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="returnTo" value="/admin/users" />
      {ids.map((id) => (
        <input key={id} type="hidden" name="userIds" value={id} />
      ))}
    </>
  );
}
