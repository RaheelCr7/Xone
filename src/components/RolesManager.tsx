"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/buttonStyles";

export interface RoleRow {
  id: number;
  name: string;
  departmentId: number | null;
  isTopOfHierarchy: boolean;
  warningPolicyApplies: boolean;
  notificationsEnabled: boolean;
  users: number;
  kpis: number;
}

type Action = (formData: FormData) => void | Promise<void>;

const RULES: { name: "isTopOfHierarchy" | "warningPolicyApplies" | "notificationsEnabled"; title: string; help: string; icon: ReactNode }[] = [
  {
    name: "isTopOfHierarchy",
    title: "Top of the organisation",
    help: "No manager above them, never scored, sees everyone.",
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
  departments,
  initialRoleId,
  startAdding,
  saved,
  createAction,
  updateAction,
  deleteAction,
}: {
  roles: RoleRow[];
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

  const deptName = new Map(departments.map((d) => [d.id, d.name]));
  const groups = new Map<string, RoleRow[]>();
  for (const role of roles) {
    if (query && !role.name.toLowerCase().includes(query.toLowerCase())) continue;
    const key = role.departmentId ? (deptName.get(role.departmentId) ?? "No department") : "No department";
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
        <div className="mt-2">
          {[...groups.entries()].map(([dept, list]) => (
            <div key={dept}>
              <p className="px-2 pb-1 pt-3 text-xs text-slate-400">{dept}</p>
              {list.map((role) => {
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
                    <span className="min-w-0 flex-1 truncate">{role.name}</span>
                    <span className="text-xs text-slate-400">{role.users}</span>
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
            <p className="text-base font-semibold text-ink">New staff role</p>
            <input type="hidden" name="notificationsEnabled" value="on" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Role name</label>
                <input name="name" required placeholder="Senior Developer" className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Department</label>
                <select name="departmentId" defaultValue="" data-testid="role-department" className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm">
                  <option value="">No department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-sm text-slate-500">Notifications start on. You can set the other rules and the KPIs after the role is created.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className={buttonClass({ variant: "ghost" })}>Cancel</button>
              <button type="submit" className={buttonClass({})}>Create role</button>
            </div>
          </form>
        </Card>
      ) : selected ? (
        <Card key={selected.id}>
          <form action={updateAction} className="space-y-5">
            <input type="hidden" name="roleId" value={selected.id} />
            <div className="flex items-center gap-2">
              <p className="flex-1 text-xl font-semibold text-ink">{selected.name}</p>
              {selected.isTopOfHierarchy && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Top of the organisation</span>}
              {saved && <span className="text-sm text-emerald-600">Saved</span>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-slate-50 px-3 py-2.5">
                <p className="text-xs text-slate-500">People in this role</p>
                <p className="text-xl font-semibold text-ink">{selected.users}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 px-3 py-2.5">
                <p className="text-xs text-slate-500">KPIs scored</p>
                <p className="text-xl font-semibold text-ink">{selected.kpis}</p>
                <Link href={`/admin/kpis?role=${selected.id}`} className="text-sm font-medium text-primary hover:underline">
                  {selected.kpis > 0 ? "Manage KPIs" : "Add KPIs"} &rarr;
                </Link>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Role name</label>
                <input name="name" required defaultValue={selected.name} className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Department</label>
                <select name="departmentId" defaultValue={selected.departmentId ?? ""} data-testid="role-department" className="w-full rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm">
                  <option value="">No department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">Rules for this role. Tap a tile to turn it on or off.</p>
              <div className="flex flex-wrap gap-3">
                {RULES.map((rule) => (
                  <RuleTile key={rule.name} {...rule} defaultOn={selected[rule.name]} />
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              {selected.users > 0 ? (
                <button type="button" onClick={() => setDeleteNote(`Move the ${selected.users} ${selected.users === 1 ? "person" : "people"} to another role first.`)} className={buttonClass({ variant: "danger" })}>
                  Delete role
                </button>
              ) : (
                <button type="submit" formAction={deleteAction} className={buttonClass({ variant: "danger" })}>
                  Delete role
                </button>
              )}
              <span className="flex-1 text-sm text-slate-500">{deleteNote}</span>
              <button type="submit" className={buttonClass({})}>Save changes</button>
            </div>
          </form>
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-slate-500">Pick a role on the left, or add a new one.</p>
        </Card>
      )}
    </div>
  );
}
