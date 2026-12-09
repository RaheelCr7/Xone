"use client";

import { useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";

interface Member { id: number; fullName: string; jobTitle: string | null; currentProjectCount: number; projects: { id: number; name: string; current: boolean }[] }

export default function DepartmentPeople({ members }: { members: Member[] }) {
   const [query, setQuery] = useState("");
   const [status, setStatus] = useState<"all" | "allocated" | "shared" | "free">("all");
   const [shown, setShown] = useState(25);
   const search = query.trim().toLowerCase();
   const counts = { all: members.length, allocated: members.filter(person => person.currentProjectCount > 0).length, shared: members.filter(person => person.currentProjectCount > 1).length, free: members.filter(person => person.currentProjectCount === 0).length };
   const filtered = members.filter(person => (status === "all" || (status === "allocated" && person.currentProjectCount > 0) || (status === "shared" && person.currentProjectCount > 1) || (status === "free" && person.currentProjectCount === 0)) && (!search || [person.fullName, person.jobTitle ?? "", ...person.projects.map(p => p.name)].some(text => text.toLowerCase().includes(search))));
   return <div data-testid="department-people">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
         <h2 id="department-team-heading" className="text-lg font-semibold text-ink">Team ({members.length})</h2>
         <input type="search" aria-label="Search department people" placeholder="Search people, roles or projects" value={query} onChange={event => { setQuery(event.target.value); setShown(25); }} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-80" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by allocation status">{([['all', 'All'], ['allocated', 'Allocated'], ['shared', 'Shared'], ['free', 'Free']] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={status === key} onClick={() => { setStatus(key); setShown(25); }} className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${status === key ? "bg-primary text-on-primary" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label} ({counts[key]})</button>)}</div>
      <div className="overflow-x-auto">
         <table className="w-full min-w-[800px] text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="py-3 pr-4 font-medium">Person</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Allocation status</th><th className="py-3 pl-4 font-medium">Projects</th></tr></thead>
            <tbody>{filtered.slice(0, shown).map(member => <tr key={member.id} className="border-b border-slate-100 last:border-0">
               <td className="py-3 pr-4"><Link href={`/admin/users/${member.id}`} className="inline-flex items-center gap-3 font-medium text-ink hover:text-primary"><Avatar name={member.fullName} size={28} />{member.fullName}</Link></td>
               <td className="px-4 py-3 text-slate-600">{member.jobTitle ?? "—"}</td>
               <td className="px-4 py-3"><Badge variant={member.currentProjectCount > 1 ? "warning" : member.currentProjectCount > 0 ? "neutral" : "success"}>{member.currentProjectCount > 1 ? "Shared" : member.currentProjectCount > 0 ? "Allocated" : "Free"}</Badge><p className="mt-1 text-xs text-slate-500">{member.currentProjectCount ? `100% allocated · ${member.currentProjectCount} ${member.currentProjectCount === 1 ? "project" : "projects"}` : member.projects.length ? "100% free now · booked ahead" : "100% free"}</p></td>
               <td className="py-3 pl-4"><div className="flex flex-wrap gap-1.5">{member.projects.length ? member.projects.map(project => <Link key={project.id} href={`/admin/projects/${project.id}`} className="rounded-lg bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10">{project.name}{!project.current && " · upcoming"}</Link>) : <span className="text-xs text-slate-400">No current or upcoming projects</span>}</div></td>
            </tr>)}</tbody>
         </table>
      </div>
      {filtered.length === 0 && <p className="py-5 text-sm text-slate-500">{members.length ? "No people match your search." : "Nobody is in this department yet. Set the department on a person’s page."}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>Showing {Math.min(shown, filtered.length)} of {filtered.length} people</span>{shown < filtered.length && <Button type="button" variant="secondary" size="sm" onClick={() => setShown(filtered.length)}>Show all {filtered.length} people</Button>}</div>
   </div>;
}
