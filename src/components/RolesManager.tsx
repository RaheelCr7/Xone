"use client";
import { SCORING_ENABLED } from "@/lib/features";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import StaffRoleAssignments, { type StaffRoleEmployee } from "@/components/StaffRoleAssignments";
import StaffRolePermissions from "@/components/StaffRolePermissions";
import type { AdminCapability } from "@/lib/capabilities";
import Card from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/buttonStyles";

export interface RoleRow {
  id: number;
  name: string;
  hierarchyOrder?: number | null;
  departmentId: number | null;
  isTopOfHierarchy: boolean;
  warningPolicyApplies: boolean;
  notificationsEnabled: boolean;
  users: number;
  members?: { id: number; fullName: string; department: string; isActive: boolean; isSuspended: boolean }[];
  kpis: number;
  capabilities?: AdminCapability[];
  departmentsUsed?: { id: number; name: string; people: number }[];
}

type Action = (formData: FormData) => void | Promise<void>;

const RULES: { name: "isTopOfHierarchy" | "warningPolicyApplies" | "notificationsEnabled"; title: string; help: string; icon: ReactNode }[] = [
  {
    name: "isTopOfHierarchy",
    title: "Top of the organisation",
    help: "No manager above them; organisation-wide visibility.",
    icon: <path d="M3 8l4 4 5-8 5 8 4-4-2 11H5L3 8z" />,
  },
  {
    name: "warningPolicyApplies",
    title: "Warnings apply",
    help: "They can receive formal warnings from the scoring policy.",
    icon: <path d="M12 3l10 18H2L12 3zm0 7v5m0 3v.01" />,
  },
  {
    name: "notificationsEnabled",
    title: "Send notifications",
    help: "Reminders and alerts by email and in the app.",
    icon: <path d="M6 16V11a6 6 0 1112 0v5l2 2H4l2-2zm4 4a2 2 0 004 0" />,
  },
];

function RuleTile({ name, title, help, icon, defaultOn }: { name: string; title: string; help: string; icon: ReactNode; defaultOn: boolean }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setOn(!on)}
      className={`flex flex-1 basis-40 flex-col rounded-2xl border p-3 text-left transition-colors ${
        on ? "border-2 border-primary bg-primary/10 p-[11px]" : "border-slate-200 bg-surface hover:bg-slate-50"
      }`}
    >
      {on && <input type="hidden" name={name} value="on" />}
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-slate-600" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icon}
      </svg>
      <span className="mt-1.5 text-sm font-medium text-ink">{title}</span>
      <span className="mt-0.5 text-xs text-slate-500">{help}</span>
      <span className={`mt-2 text-xs font-semibold ${on ? "text-primary" : "text-slate-400"}`}>{on ? "On" : "Off"}</span>
    </button>
  );
}

export default function RolesManager({
  roles,
  initialRoleId,
  startAdding,
  saved,
  createAction,
  updateAction,
  deleteAction,
  employees = [],
  assignAction,
}: {
  roles: RoleRow[];
  employees?: StaffRoleEmployee[];
  assignAction?: Action;
  departments: { id: number; name: string }[];
  initialRoleId: number | null;
  startAdding: boolean;
  saved: boolean;
  createAction: Action;
  updateAction: Action;
  deleteAction: Action;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(initialRoleId);
  const [adding, setAdding] = useState(startAdding);
  const [query, setQuery] = useState("");
  const [deleteNote, setDeleteNote] = useState("");
  const [showUnused, setShowUnused] = useState(roles.find(role => role.id === initialRoleId)?.users === 0);

  const groups = new Map<string, RoleRow[]>();
  for (const role of roles) {
    if (!showUnused && role.users === 0) continue;
    if (query && !role.name.toLowerCase().includes(query.toLowerCase())) continue;
    const key = "All employee roles";
    groups.set(key, [...(groups.get(key) ?? []), role]);
  }
  const selected = roles.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
      <Card className="self-start !p-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search roles"
          aria-label="Search roles"
          className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm"
        />
        <label className="mt-3 flex cursor-pointer items-center gap-2 px-1 text-xs text-slate-600"><input type="checkbox" checked={showUnused} onChange={event => setShowUnused(event.target.checked)} />Show unused roles ({roles.filter(role => role.users === 0).length})</label>
        <p className="mt-2 px-1 text-xs text-slate-500">{roles.filter(role => role.users > 0).length} roles assigned to current employees</p>
        <div className="mt-2">
          {[...groups.entries()].map(([dept, list]) => (
            <div key={dept}>
              <p className="px-2 pb-1 pt-3 text-xs text-slate-400">{dept}</p>
              {[...list].sort((a, b) => (a.hierarchyOrder ?? 999) - (b.hierarchyOrder ?? 999) || a.name.localeCompare(b.name)).map((role) => {
                const active = !adding && role.id === selectedId;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(role.id);
                      setAdding(false);
                      setDeleteNote("");
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm ${
                      active ? "border-primary/40 bg-primary/10 font-medium text-ink" : "border-transparent text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {role.hierarchyOrder != null && <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary-soft text-xs text-primary">{role.hierarchyOrder}</span>}
                    <span className="min-w-0 flex-1 break-words">{role.name}{role.users === 0 && <span className="ml-1 text-xs font-normal text-slate-400">Unused</span>}</span>
                    <span className="text-xs text-slate-500" title="Employees assigned to this role">{role.departmentsUsed?.find(department => department.name === dept)?.people ?? role.users}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {groups.size === 0 && <p className="px-2 py-3 text-sm text-slate-400">No roles match.</p>}
        </div>
        <button type="button" onClick={() => setAdding(true)} className={`${buttonClass({ variant: "outline" })} mt-3 w-full`}>
          + Add role
        </button>
      </Card>

      {adding ? (
        <Card>
          <form action={createAction} className="space-y-4">
            <p className="text-base font-semibold text-ink">New employee role</p>
            <input type="hidden" name="notificationsEnabled" value="on" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Role name</label>
                <input name="name" required placeholder="Senior Developer" className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
              </div>

            </div>
            <p className="text-sm text-slate-500">Notifications start on. You can configure role rules after the role is created.</p>
            <label className="block text-xs font-medium text-slate-500">Hierarchy position<input name="hierarchyOrder" type="number" min={1} max={100} placeholder="Optional; 1 is highest" className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label>
            <StaffRolePermissions />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className={buttonClass({ variant: "ghost" })}>Cancel</button>
              <button type="submit" className={buttonClass({})}>Create role</button>
            </div>
          </form>
        </Card>
      ) : selected ? (
        <Card key={selected.id}>
          <form action={updateAction} className="space-y-5">
            <input type="hidden" name="roleId" value={selected.id} />{!SCORING_ENABLED && selected.warningPolicyApplies && <input type="hidden" name="warningPolicyApplies" value="on" />}
            <label className="block text-xs font-medium text-slate-500">Hierarchy position<input name="hierarchyOrder" type="number" min={1} max={100} defaultValue={selected.hierarchyOrder ?? ""} placeholder="Optional; 1 is highest" className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" /><span className="mt-1 block text-xs font-normal text-slate-400">Position within the department. Reporting managers and access rules are managed separately.</span></label>
            <div className="flex items-center gap-2">
              <p className="flex-1 text-xl font-semibold text-ink">{selected.name}</p>
              {selected.isTopOfHierarchy && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Top of the organisation</span>}
              {saved && <span className="text-sm text-emerald-600">Saved</span>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <details className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5" data-testid="staff-role-members">
                <summary className="cursor-pointer list-none rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
                  <span className="block text-xs text-slate-500">People in this role</span>
                  <span className="mt-1 flex items-center justify-between gap-3"><span className="text-xl font-semibold text-ink">{selected.users}</span><span className="inline-flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-xs font-semibold text-primary">View employees <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg></span></span>
                </summary>
                <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto border-t border-slate-200 pt-3" aria-label={`Employees assigned to ${selected.name}`}>
                  {(selected.members ?? []).map(person => <li key={person.id}>
                    <Link href={`/admin/users/${person.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface p-3 text-sm no-underline transition hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary">
                      <span className="min-w-0"><span className="block font-semibold text-ink">{person.fullName}</span><span className="mt-1 block text-xs text-slate-500">{person.department}</span></span>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-xs ${!person.isActive ? "bg-slate-100 text-slate-500" : person.isSuspended ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{!person.isActive ? "Inactive" : person.isSuspended ? "Suspended" : "Active"}</span>
                    </Link>
                  </li>)}
                  {!selected.users && <li className="py-2 text-sm text-slate-500">No employees are assigned to this role.</li>}
                </ul>
              </details>
              {SCORING_ENABLED && <div className="rounded-2xl bg-slate-50 px-3 py-2.5">
                <p className="text-xs text-slate-500">KPIs scored</p>
                <p className="text-xl font-semibold text-ink">{selected.kpis}</p>
                <Link href={`/admin/kpis?role=${selected.id}`} className="text-sm font-medium text-primary hover:underline">
                  {selected.kpis > 0 ? "Manage KPIs" : "Add KPIs"} &rarr;
                </Link>
              </div>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Role name</label>
                <input name="name" required defaultValue={selected.name} className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
              </div>

            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">Rules for this role. Tap a tile to turn it on or off.</p>
              <div className="flex flex-wrap gap-3">
                {RULES.filter(rule => SCORING_ENABLED || rule.name !== "warningPolicyApplies").map((rule) => (
                  <RuleTile key={rule.name} {...rule} defaultOn={selected[rule.name]} />
                ))}
              </div>
            </div>

            <StaffRolePermissions enabled={selected.capabilities} />
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => setDeleteNote(deleteNote ? "" : "confirm")} className={buttonClass({ variant: "danger" })}>Delete role</button>
              <span className="flex-1" />
              <button type="submit" className={buttonClass({})}>Save changes</button>
            </div>
          </form>
          {assignAction && <StaffRoleAssignments role={selected} employees={employees} assignAction={assignAction} />}
          {deleteNote && <form action={deleteAction} className="mt-5 rounded-xl border border-rose-200 p-4">
            <input type="hidden" name="roleId" value={selected.id} />
            <p className="text-sm font-medium text-ink">Delete {selected.name}?</p>
            <p className="mt-1 text-xs text-slate-500">If anyone holds this role, they must first move to an existing employee role. The replacement role determines their permissions. Departments stay unchanged.</p>
            <label className="mt-3 block text-sm">Replacement employee role<select name="replacementRoleId" defaultValue="" required={selected.users > 0} className="mt-1 block w-full rounded-xl border border-slate-200 bg-surface px-3 py-2">
              <option value="">Choose a replacement role</option>{roles.filter(role => role.id !== selected.id).map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select></label>
            <button type="submit" className={`${buttonClass({ variant: "danger" })} mt-3`}>Reassign employees and delete role</button>
          </form>}
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-slate-500">Pick a role on the left, or add a new one.</p>
        </Card>
      )}
    </div>
  );
}
