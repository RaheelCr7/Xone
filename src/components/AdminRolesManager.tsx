"use client";
import { SCORING_ENABLED, isScoringCapability } from "@/lib/features";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import PageHeader from "@/components/screen/PageHeader";
import type { AdminCapability } from "@/lib/capabilities";
import { CAPABILITY_AREAS as ALL_CAPABILITY_AREAS, CAPABILITY_LABELS, TOTAL_CAPABILITIES, areaCoverage, diffCapabilities, type AreaLevel } from "@/lib/capabilityCatalog";

const CAPABILITY_AREAS = ALL_CAPABILITY_AREAS.map(area => ({ ...area, items: area.items.filter(item => SCORING_ENABLED || !isScoringCapability(item.key)) })).filter(area => area.items.length > 0);

export interface RoleData {
   id: number;
   name: string;
   userCount: number;
   /** First few people with this role, for the "See who" list. */
   people: { id: number; fullName: string }[];
   capabilities: AdminCapability[];
}

export type PermissionRoleEmployee = { id: number; fullName: string; adminRoleId: number | null; staffRole: string; department: string };

type Action = (formData: FormData) => Promise<void>;

interface Props {
   roles: RoleData[];
   employees: PermissionRoleEmployee[];
   assignAction: Action;
   initialRoleId: number | null;
   saved: boolean;
   error?: string;
   createAction: Action;
   updateAction: Action;
   deleteAction: Action;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const LEVEL_STYLE: Record<AreaLevel, string> = {
   all: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
   some: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
   none: "bg-surface text-slate-500 ring-1 ring-slate-200",
};

export default function AdminRolesManager({ roles, employees, assignAction, initialRoleId, saved, error, createAction, updateAction, deleteAction }: Props) {
   const [selected, setSelected] = useState<number | "new">(
      roles.some((r) => r.id === initialRoleId) ? (initialRoleId as number) : roles[0]?.id ?? "new",
   );
   const [dirty, setDirty] = useState(false);
   const [roleQuery, setRoleQuery] = useState("");

   const role = selected === "new" ? null : roles.find((r) => r.id === selected) ?? null;
   const active = selected === "new" || role ? selected : roles[0]?.id ?? "new";

   function choose(next: number | "new") {
      if (next === active) return;
      if (dirty && !window.confirm("You have unsaved changes. Discard them?")) return;
      setDirty(false);
      setSelected(next);
   }

   const editorKey = role ? `${role.id}:${role.name}:${role.capabilities.join(",")}` : "new";
   const needle = roleQuery.trim().toLowerCase();
   const listed = roles.filter((r) => !needle || r.name.toLowerCase().includes(needle));

   return (
      <div>
         <PageHeader title="Permission roles" subtitle="Create reusable permission sets and assign them to employees in any department. Staff titles and reporting lines stay separate. Changes apply on the next page request.">
            <Button type="button" onClick={() => choose("new")} data-testid="new-role-button">New role</Button>
         </PageHeader>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <div className="mt-5 grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)] md:items-start">
            {/* Phones: a plain dropdown. Larger screens: the role list. */}
            <label className="block md:hidden">
               <span className="text-xs font-medium text-slate-500">Role</span>
               <select
                  value={active === "new" ? "new" : String(active)}
                  onChange={(e) => choose(e.target.value === "new" ? "new" : Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-ink"
               >
                  {roles.map((r) => (
                     <option key={r.id} value={r.id}>{r.name} ({r.userCount})</option>
                  ))}
                  <option value="new">New role (not saved)</option>
               </select>
            </label>

            <aside className="hidden overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)] md:block" aria-label="Roles">
               <div className="border-b border-slate-100 p-2.5">
                  <input
                     type="search"
                     value={roleQuery}
                     onChange={(e) => setRoleQuery(e.target.value)}
                     placeholder="Find a role"
                     aria-label="Find a role"
                     className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-sm"
                  />
               </div>
               <div role="tablist" aria-orientation="vertical" aria-label="Permission roles">
                  {active === "new" && (
                     <div role="tab" aria-selected className="border-b border-slate-100 border-l-[3px] border-l-primary bg-primary-soft px-3 py-2.5 text-sm font-medium text-primary">
                        New role <span className="font-normal text-slate-500">not saved</span>
                     </div>
                  )}
                  {listed.map((r) => {
                     const isActive = active === r.id;
                     return (
                        <button
                           key={r.id}
                           type="button"
                           role="tab"
                           aria-selected={isActive}
                           aria-label={`${r.name}, ${r.userCount === 0 ? "nobody has it" : plural(r.userCount, "person", "people")}, ${r.capabilities.length} of ${TOTAL_CAPABILITIES} permissions on`}
                           data-testid="role-chip"
                           onClick={() => choose(r.id)}
                           className={`block w-full border-b border-slate-100 border-l-[3px] px-3 py-2.5 text-left transition last:border-b-0 ${
                              isActive ? "border-l-primary bg-primary-soft" : "border-l-transparent hover:bg-slate-50"
                           }`}
                        >
                           <span className="flex items-baseline justify-between gap-2">
                              <span className={`truncate text-sm ${isActive ? "font-semibold text-primary" : "text-ink"}`}>{r.name}</span>
                              <span className={`shrink-0 text-xs ${r.userCount === 0 ? "text-amber-700" : "text-slate-500"}`}>{r.userCount === 0 ? "none" : r.userCount}</span>
                           </span>
                           <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                              <span className="block h-full rounded-full bg-primary" style={{ width: `${(r.capabilities.length / TOTAL_CAPABILITIES) * 100}%` }} />
                           </span>
                        </button>
                     );
                  })}
                  {listed.length === 0 && <p className="px-3 py-4 text-center text-xs text-slate-500">No role matches “{roleQuery}”.</p>}
               </div>
            </aside>

            <RoleEditor
               key={editorKey}
               role={role}
               employees={employees}
               assignAction={assignAction}
               otherRoles={roles.filter((r) => r.id !== role?.id)}
               justSaved={saved && role !== null && role.id === initialRoleId}
               onDirtyChange={setDirty}
               submitAction={role ? updateAction : createAction}
               deleteAction={deleteAction}
            />
         </div>
      </div>
   );
}

function RoleEditor({
   role,
   employees,
   assignAction,
   otherRoles,
   justSaved,
   onDirtyChange,
   submitAction,
   deleteAction,
}: {
   role: RoleData | null;
   employees: PermissionRoleEmployee[];
   assignAction: Action;
   otherRoles: RoleData[];
   justSaved: boolean;
   onDirtyChange: (dirty: boolean) => void;
   submitAction: Action;
   deleteAction: Action;
}) {
   const savedSet = useMemo(() => new Set<AdminCapability>(role?.capabilities ?? []), [role]);
   const [name, setName] = useState(role?.name ?? "");
   const [draft, setDraft] = useState<Set<AdminCapability>>(() => new Set(savedSet));
   const [query, setQuery] = useState("");
   const [open, setOpen] = useState<Record<string, boolean>>({ [CAPABILITY_AREAS[0].key]: true });
   const [confirmDelete, setConfirmDelete] = useState(false);
   const [showPeople, setShowPeople] = useState(false);

   const changes = diffCapabilities(savedSet, draft);
   const renamed = role !== null && name.trim() !== role.name;
   const dirty = role ? changes.length > 0 || renamed : name.trim() !== "" || draft.size > 0;
   useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

   function toggle(key: AdminCapability) {
      setDraft((prev) => {
         const next = new Set(prev);
         if (next.has(key)) next.delete(key);
         else next.add(key);
         return next;
      });
   }

   function setArea(keys: AdminCapability[], on: boolean) {
      setDraft((prev) => {
         const next = new Set(prev);
         for (const key of keys) {
            if (on) next.add(key);
            else next.delete(key);
         }
         return next;
      });
   }

   function jumpTo(areaKey: string) {
      setOpen((o) => ({ ...o, [areaKey]: true }));
      setQuery("");
      window.setTimeout(() => document.getElementById(`area-${areaKey}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
   }

   const needle = query.trim().toLowerCase();
   const coverage = CAPABILITY_AREAS.map((area) => ({ area, ...areaCoverage(area, draft) }));
   const coveredAreas = coverage.filter((c) => c.level !== "none").length;
   const summaryText = changes.slice(0, 4).map((c) => `${c.added ? "Adds" : "Removes"} ${CAPABILITY_LABELS[c.key].toLowerCase()}`).join(" · ");
   const hiddenPeople = role ? role.userCount - role.people.length : 0;

   return (
      <div className="min-w-0">
         <form action={submitAction} data-testid="role-form">
            {role && <input type="hidden" name="adminRoleId" value={role.id} />}
            {[...draft].map((key) => (
               <input key={key} type="hidden" name={key} value="on" />
            ))}

            <div className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)]">
               <div className="flex flex-wrap items-center gap-3">
                  <label className="min-w-[12rem] flex-1">
                     <span className="sr-only">Role name</span>
                     <input
                        name="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        placeholder="Role name, for example Support Admin"
                        className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-base font-semibold text-ink"
                     />
                  </label>
                  {otherRoles.length > 0 && (
                     <details className="relative">
                        <summary className="cursor-pointer list-none rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">Copy from</summary>
                        <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-surface py-1 shadow-lg">
                           <p className="px-3 py-1.5 text-xs text-slate-500">Replace these switches with another role&apos;s.</p>
                           {otherRoles.map((r) => (
                              <button
                                 key={r.id}
                                 type="button"
                                 onClick={(event) => {
                                    setDraft(new Set(r.capabilities));
                                    event.currentTarget.closest("details")?.removeAttribute("open");
                                 }}
                                 className="block w-full px-3 py-1.5 text-left text-sm text-ink hover:bg-slate-50"
                              >
                                 {r.name}
                              </button>
                           ))}
                        </div>
                     </details>
                  )}
               </div>

               <div className="mt-3 grid grid-cols-3 gap-2" data-testid="role-summary">
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                     <p className="text-[11px] text-slate-500">People</p>
                     <p className="text-lg font-semibold text-ink">{role ? role.userCount : "-"}</p>
                     {role && role.userCount > 0 ? (
                        <button type="button" onClick={() => setShowPeople((v) => !v)} aria-expanded={showPeople} className="text-xs font-medium text-primary hover:underline">
                           {showPeople ? "Hide" : "See who"}
                        </button>
                     ) : (
                        <p className="text-xs text-slate-400">{role ? "Nobody yet" : "Not saved yet"}</p>
                     )}
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                     <p className="text-[11px] text-slate-500">Permissions on</p>
                     <p className="text-lg font-semibold text-ink">{draft.size} of {TOTAL_CAPABILITIES}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                     <p className="text-[11px] text-slate-500">Areas covered</p>
                     <p className="text-lg font-semibold text-ink">{coveredAreas} of {CAPABILITY_AREAS.length}</p>
                  </div>
               </div>

               {showPeople && role && (
                  <ul className="mt-3 flex flex-wrap gap-1.5" data-testid="role-people">
                     {role.people.map((person) => (
                        <li key={person.id}>
                           <Link href={`/admin/users/${person.id}`} className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs text-ink hover:bg-slate-200">
                              {person.fullName}
                           </Link>
                        </li>
                     ))}
                     {hiddenPeople > 0 && <li className="px-1 py-1 text-xs text-slate-500">and {hiddenPeople} more</li>}
                  </ul>
               )}

               <p className="mt-4 text-[11px] font-medium text-slate-500">What this role covers</p>
               <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2" data-testid="area-coverage">
                  {coverage.map(({ area, on, total, level }) => (
                     <button
                        key={area.key}
                        type="button"
                        onClick={() => jumpTo(area.key)}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition hover:brightness-95 ${LEVEL_STYLE[level]}`}
                     >
                        <span className="truncate">{area.title}</span>
                        <span className="shrink-0 font-medium">{level === "none" ? "None" : level === "all" ? "All" : `${on} of ${total}`}</span>
                     </button>
                  ))}
               </div>
            </div>

            <input
               type="search"
               value={query}
               onChange={(e) => setQuery(e.target.value)}
               placeholder="Search permissions, for example reset password"
               aria-label="Search permissions"
               className="mt-3 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm"
            />

            <div className="mt-3 space-y-2.5">
               {CAPABILITY_AREAS.map((area) => {
                  const items = area.items.filter((i) => !needle || `${i.label} ${i.description}`.toLowerCase().includes(needle));
                  if (items.length === 0) return null;
                  const on = area.items.filter((i) => draft.has(i.key)).length;
                  const expanded = needle !== "" || open[area.key];
                  const keys = area.items.map((i) => i.key);
                  return (
                     <section key={area.key} id={`area-${area.key}`} className="scroll-mt-4 overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)]" data-testid="capability-area">
                        <button
                           type="button"
                           onClick={() => setOpen((o) => ({ ...o, [area.key]: !o[area.key] }))}
                           aria-expanded={expanded}
                           className="flex w-full items-center gap-3 px-4 py-3 text-left"
                        >
                           <span className="flex-1 text-sm font-semibold text-ink">{area.title}</span>
                           <span className="text-xs text-slate-500">{on === 0 ? "None" : on === area.items.length ? "All" : `${on} of ${area.items.length}`}</span>
                           <span className="h-1 w-16 overflow-hidden rounded bg-slate-100" aria-hidden="true">
                              <span className="block h-full bg-primary" style={{ width: `${(on / area.items.length) * 100}%` }} />
                           </span>
                           <span className="text-slate-400" aria-hidden="true">{expanded ? "▴" : "▾"}</span>
                        </button>
                        {expanded && (
                           <div>
                              <div className="flex justify-end gap-3 px-4 pb-1">
                                 <button type="button" onClick={() => setArea(keys, true)} className="text-xs font-medium text-primary hover:underline">Turn all on</button>
                                 <button type="button" onClick={() => setArea(keys, false)} className="text-xs font-medium text-primary hover:underline">Turn all off</button>
                              </div>
                              {items.map((item) => {
                                 const isOn = draft.has(item.key);
                                 const changed = isOn !== savedSet.has(item.key);
                                 return (
                                    <div key={item.key} className={`flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 ${changed ? "bg-amber-50" : ""}`}>
                                       <div className="min-w-0 flex-1">
                                          <p className="text-sm font-medium text-ink">{item.label}</p>
                                          <p className="text-xs text-slate-500">{item.description}</p>
                                       </div>
                                       {changed && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">changed</span>}
                                       <button
                                          type="button"
                                          role="switch"
                                          aria-checked={isOn}
                                          aria-label={item.label}
                                          data-testid={`switch-${item.key}`}
                                          onClick={() => toggle(item.key)}
                                          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${isOn ? "bg-primary" : "bg-slate-300"}`}
                                       >
                                          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${isOn ? "left-[1.125rem]" : "left-0.5"}`} />
                                       </button>
                                    </div>
                                 );
                              })}
                           </div>
                        )}
                     </section>
                  );
               })}
               {needle && CAPABILITY_AREAS.every((a) => !a.items.some((i) => `${i.label} ${i.description}`.toLowerCase().includes(needle))) && (
                  <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">No permission matches “{query}”.</p>
               )}
            </div>

            {justSaved && !dirty && (
               <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700" data-testid="saved-banner">Saved. {role?.name} is up to date.</p>
            )}

            {dirty && (
               <div className="sticky bottom-3 z-10 mt-4 rounded-2xl border border-slate-300 bg-surface p-4 shadow-lg" data-testid="save-bar">
                  <p className="text-sm font-semibold text-ink">
                     {role
                        ? [changes.length ? `${plural(changes.length, "unsaved permission change", "unsaved permission changes")}` : "", renamed ? "Name changed" : ""].filter(Boolean).join(" · ")
                        : "New role, not saved yet"}
                  </p>
                  {summaryText && (
                     <p className="mt-1 text-xs text-slate-500">
                        {summaryText}
                        {changes.length > 4 ? ` · and ${changes.length - 4} more` : ""}
                     </p>
                  )}
                  <div className="mt-3 flex gap-2">
                     <Button type="submit" variant="primary">{role ? "Save changes" : "Create role"}</Button>
                     {role && (
                        <Button
                           type="button"
                           variant="secondary"
                           onClick={() => {
                              setDraft(new Set(savedSet));
                              setName(role.name);
                           }}
                        >
                           Discard
                        </Button>
                     )}
                  </div>
               </div>
            )}
         </form>

         {role && <RoleAssignments role={role} employees={employees} assignAction={assignAction} />}

         {role && (
            <div className="mt-6 rounded-2xl border border-rose-200 p-4" data-testid="delete-zone">
               {!confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-3">
                     <div className="min-w-[12rem] flex-1">
                        <p className="text-sm font-semibold text-ink">Delete this role</p>
                        <p className="text-xs text-slate-500">
                           {role.userCount > 0
                              ? `Move the ${plural(role.userCount, "person", "people")} on it to another role first.`
                              : "No one has this role, so it's safe to remove."}
                        </p>
                     </div>
                     <Button type="button" variant="danger" onClick={() => setConfirmDelete(true)}>Delete role</Button>
                  </div>
               ) : (
                  <form action={deleteAction}>
                     <input type="hidden" name="adminRoleId" value={role.id} />
                     <p className="text-sm text-rose-700">Delete “{role.name}”? This can&apos;t be undone.</p>
                     {role.userCount > 0 && <div className="mt-3">
                        <label htmlFor="replacement-permission-role" className="block text-sm font-medium text-ink">Move all {role.userCount} assigned employees to</label>
                        <select id="replacement-permission-role" name="replacementRoleId" required defaultValue="" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm">
                           <option value="" disabled>Choose an existing permission role</option>
                           {otherRoles.map(other => <option key={other.id} value={other.id}>{other.name}</option>)}
                        </select>
                        <p className="mt-2 text-xs text-slate-500">Employees receive the replacement role’s permissions before this role is deleted, including inactive employees. Staff titles and departments stay unchanged.</p>
                        {!otherRoles.length && <p role="alert" className="mt-2 text-sm text-rose-700">Create a replacement role first.</p>}
                     </div>}
                     <div className="mt-3 flex gap-2">
                        <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>Keep role</Button>
                        <Button type="submit" variant="danger" disabled={role.userCount > 0 && !otherRoles.length}>{role.userCount > 0 ? "Reassign employees and delete" : "Yes, delete"}</Button>
                     </div>
                  </form>
               )}
            </div>
         )}
      </div>
   );
}

function RoleAssignments({ role, employees, assignAction }: { role: RoleData; employees: PermissionRoleEmployee[]; assignAction: Action }) {
   const [search, setSearch] = useState("");
   const [selected, setSelected] = useState<number[]>([]);
   const candidates = employees.filter(person => person.adminRoleId !== role.id);
   const visible = candidates.filter(person => `${person.fullName} ${person.department} ${person.staffRole}`.toLowerCase().includes(search.trim().toLowerCase()));
   return <section className="mt-6 rounded-2xl border border-slate-200 bg-surface p-4" aria-label="Assign employees">
      <h2 className="font-semibold text-ink">Assign employees</h2>
      <p className="mt-1 text-sm text-slate-500">Select employees from any department. This replaces their current permission role with {role.name}.</p>
      <input type="search" aria-label="Find employees to assign" placeholder="Search name, employee role or department" value={search} onChange={event => setSearch(event.target.value)} className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm" />
      <form action={assignAction} className="mt-3">
         <input type="hidden" name="adminRoleId" value={role.id} />
         {selected.map(id => <input key={id} type="hidden" name="userIds" value={id} />)}
         <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
            {visible.map(person => <label key={person.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-3 last:border-0 hover:bg-primary-soft">
               <input type="checkbox" checked={selected.includes(person.id)} onChange={event => setSelected(ids => event.target.checked ? [...ids, person.id] : ids.filter(id => id !== person.id))} className="h-4 w-4 accent-primary" />
               <span><span className="block text-sm font-medium text-ink">{person.fullName}</span><span className="block text-xs text-slate-500">{person.staffRole} · {person.department}</span></span>
            </label>)}
            {!visible.length && <p className="p-4 text-sm text-slate-500">No employees available for this search.</p>}
         </div>
         <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-slate-500">{selected.length} selected</span><Button type="submit" disabled={!selected.length}>Assign permission role</Button></div>
      </form>
   </section>;
}
