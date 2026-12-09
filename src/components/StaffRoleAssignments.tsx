"use client";
import { useState } from "react";
import Button from "@/components/ui/Button";
export type StaffRoleEmployee = { id: number; fullName: string; roleId: number | null; staffRole: string; department: string };

export default function StaffRoleAssignments({ role, employees, assignAction }: { role: { id: number; name: string }; employees: StaffRoleEmployee[]; assignAction: (data: FormData) => void | Promise<void> }) {
   const [search, setSearch] = useState("");
   const [selected, setSelected] = useState<number[]>([]);
   const candidates = employees.filter(person => person.roleId !== role.id);
   const visible = candidates.filter(person => `${person.fullName} ${person.department} ${person.staffRole}`.toLowerCase().includes(search.trim().toLowerCase()));
   return <section className="mt-6 rounded-2xl border border-slate-200 bg-surface p-4" aria-label="Assign employees">
      <h2 className="font-semibold text-ink">Assign employees</h2>
      <p className="mt-1 text-sm text-slate-500">Select employees from any department. This changes their employee role to {role.name} and applies its permissions.</p>
      <input type="search" aria-label="Find employees to assign" placeholder="Search name, employee role or department" value={search} onChange={event => setSearch(event.target.value)} className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm" />
      <form action={assignAction} className="mt-3">
         <input type="hidden" name="roleId" value={role.id} />
         {selected.map(id => <input key={id} type="hidden" name="userIds" value={id} />)}
         <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
            {visible.map(person => <label key={person.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-3 last:border-0 hover:bg-primary-soft">
               <input type="checkbox" checked={selected.includes(person.id)} onChange={event => setSelected(ids => event.target.checked ? [...ids, person.id] : ids.filter(id => id !== person.id))} className="h-4 w-4 accent-primary" />
               <span><span className="block text-sm font-medium text-ink">{person.fullName}</span><span className="block text-xs text-slate-500">{person.staffRole} · {person.department}</span></span>
            </label>)}
            {!visible.length && <p className="p-4 text-sm text-slate-500">No employees available for this search.</p>}
         </div>
         <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-slate-500">{selected.length} selected</span><Button type="submit" disabled={!selected.length}>Assign employee role</Button></div>
      </form>
   </section>;
}
