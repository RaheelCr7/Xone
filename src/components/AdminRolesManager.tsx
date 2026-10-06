"use client";

import { useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import type { AdminCapability } from "@/lib/capabilities";
import { CAPABILITY_AREAS, CAPABILITY_LABELS, TOTAL_CAPABILITIES, diffCapabilities } from "@/lib/capabilityCatalog";

export interface RoleData {
   id: number;
   name: string;
   userCount: number;
   capabilities: AdminCapability[];
}

type Action = (formData: FormData) => Promise<void>;

interface Props {
   roles: RoleData[];
   initialRoleId: number | null;
   saved: boolean;
   createAction: Action;
   updateAction: Action;
   deleteAction: Action;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function AdminRolesManager({ roles, initialRoleId, saved, createAction, updateAction, deleteAction }: Props) {
   const [selected, setSelected] = useState<number | "new">(
      roles.some((r) => r.id === initialRoleId) ? (initialRoleId as number) : roles[0]?.id ?? "new",
   );
   const [dirty, setDirty] = useState(false);

   const role = selected === "new" ? null : roles.find((r) => r.id === selected) ?? null;
   const active = selected === "new" || role ? selected : roles[0]?.id ?? "new";

   function choose(next: number | "new") {
      if (next === active) return;
      if (dirty && !window.confirm("You have unsaved changes. Discard them?")) return;
      setDirty(false);
      setSelected(next);
   }

   const editorKey = role ? `${role.id}:${role.name}:${role.capabilities.join(",")}` : "new";

   return (
      <div className="mt-6">
         <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Admin roles">
            {roles.map((r) => (
               <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={active === r.id}
                  data-testid="role-chip"
                  onClick={() => choose(r.id)}
                  className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition ${
                     active === r.id ? "border-primary bg-primary/10 font-medium text-primary" : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                  }`}
               >
                  {r.name}
                  <span className="text-xs font-normal text-slate-500">{plural(r.userCount, "person", "people")}</span>
               </button>
            ))}
            <button
               type="button"
               role="tab"
               aria-selected={active === "new"}
               onClick={() => choose("new")}
               className={`rounded-full border border-dashed px-3.5 py-1.5 text-sm transition ${
                  active === "new" ? "border-primary bg-primary/10 font-medium text-primary" : "border-slate-300 text-slate-600 hover:bg-slate-50"
               }`}
            >
               + New role
            </button>
         </div>

         <RoleEditor
            key={editorKey}
            role={role}
            otherRoles={roles.filter((r) => r.id !== role?.id)}
            justSaved={saved && role !== null && role.id === initialRoleId}
            onDirtyChange={setDirty}
            submitAction={role ? updateAction : createAction}
            deleteAction={deleteAction}
         />
      </div>
   );
}

function RoleEditor({
   role,
   otherRoles,
   justSaved,
   onDirtyChange,
   submitAction,
   deleteAction,
}: {
   role: RoleData | null;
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

   const needle = query.trim().toLowerCase();
   const workedWith = CAPABILITY_AREAS.filter((a) => a.items.some((i) => draft.has(i.key))).map((a) => a.title.toLowerCase());
   const summaryText = changes.slice(0, 4).map((c) => `${c.added ? "Adds" : "Removes"} ${CAPABILITY_LABELS[c.key].toLowerCase()}`).join(" · ");

   return (
      <div className="mt-5">
         <form action={submitAction} data-testid="role-form">
            {role && <input type="hidden" name="adminRoleId" value={role.id} />}
            {[...draft].map((key) => (
               <input key={key} type="hidden" name={key} value="on" />
            ))}

            <div className="flex flex-wrap items-center gap-3">
               <label className="min-w-[14rem] flex-1">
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
                  <select
                     aria-label="Copy permissions from another role"
                     value=""
                     onChange={(e) => {
                        const source = otherRoles.find((r) => String(r.id) === e.target.value);
                        if (source) setDraft(new Set(source.capabilities));
                     }}
                     className="rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-slate-600"
                  >
                     <option value="">Copy permissions from…</option>
                     {otherRoles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                     ))}
                  </select>
               )}
            </div>

            <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3" data-testid="role-summary">
               <p className="text-xs text-slate-500">
                  {draft.size} of {TOTAL_CAPABILITIES} permissions on
                  {role ? ` · ${plural(role.userCount, "person has", "people have")} this role` : " · not saved yet"}
               </p>
               <p className="mt-0.5 text-sm text-ink">
                  Can work with: <span className="font-medium">{workedWith.length ? workedWith.join(", ") : "nothing yet"}</span>
               </p>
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
                     <section key={area.key} className="overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)]" data-testid="capability-area">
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
               ) : role.userCount > 0 ? (
                  <div>
                     <p className="text-sm text-rose-700">
                        Can&apos;t delete yet. {plural(role.userCount, "person still has", "people still have")} this role. Change their role from User Management, then try again.
                     </p>
                     <Button type="button" variant="secondary" className="mt-3" onClick={() => setConfirmDelete(false)}>Keep role</Button>
                  </div>
               ) : (
                  <form action={deleteAction}>
                     <input type="hidden" name="adminRoleId" value={role.id} />
                     <p className="text-sm text-rose-700">Delete “{role.name}”? This can&apos;t be undone.</p>
                     <div className="mt-3 flex gap-2">
                        <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>Keep role</Button>
                        <Button type="submit" variant="danger">Yes, delete</Button>
                     </div>
                  </form>
               )}
            </div>
         )}
      </div>
   );
}
