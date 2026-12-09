"use client";
import { projectFill } from "@/lib/project/colors";

import { useMemo, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import { DraggableCard, manageHref } from "@/components/resourceDnd";
import { LIST_SORTS, barSegments, visiblePeople, type ListPerson, type ListSort, type ListStatus } from "@/lib/allocationList";

const STATUS_VARIANT: Record<ListStatus, "success" | "warning" | "danger" | "neutral"> = {
   BENCH: "neutral",
   PARTIALLY_AVAILABLE: "warning",
   FULLY_ALLOCATED: "neutral",
   OVERALLOCATED: "danger",
};

const STATUS_TEXT: Record<ListStatus, string> = {
   BENCH: "Available",
   PARTIALLY_AVAILABLE: "Partly free",
   FULLY_ALLOCATED: "Fully allocated",
   OVERALLOCATED: "Over allocated",
};

function PersonCard({ person, index }: { person: ListPerson; index: number }) {
   const segments = barSegments(person);
   const over = person.total > 100;
   const body = (
      <div className="animate-row-in grid gap-4 border-b border-slate-100 bg-surface px-5 py-4 transition-colors last:border-b-0 hover:bg-primary-soft/30 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_170px_100px] md:items-center" style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }} data-testid={`alloc-card-${person.userId}`}>
         <div className="flex min-w-0 items-center gap-3">
            <Avatar name={person.name} size={36} />
            <div className="min-w-0">
               <Link href={`/resources/${person.userId}`} className="font-semibold text-ink hover:text-primary hover:underline">{person.name}</Link>
               <p className="mt-0.5 text-xs text-slate-500">{[person.role, person.discipline].filter(Boolean).join(" · ") || "Role not set"}</p>
            </div>
         </div>
         <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {person.projects.length === 0 && <span className="text-sm text-slate-500">Available for a project</span>}
            {person.projects.map((p) => (
               <Link href={`/resources/my-projects/${p.id}`} key={p.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-ink hover:border-primary">
                  <span className="h-2 w-2 rounded-full" style={{ background: projectFill(p.id) }} aria-hidden />
                  {p.name} <span className="text-slate-500">{p.percent}%</span>
               </Link>
            ))}
            {person.leave && <Badge variant={person.leave.tone}>{person.leave.label}</Badge>}
         </div>
         <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
               {person.status === "BENCH" && person.requiresProject === false
                  ? <Badge variant="neutral">No project needed</Badge>
                  : <Badge variant={STATUS_VARIANT[person.status]}>{STATUS_TEXT[person.status]}</Badge>}
               {person.shared && <span className="text-xs text-slate-500">Shared</span>}
            </div>
            {person.total > 0 && <div className="flex items-center gap-2">
               <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${person.total}% allocated`}>
                  {segments.map((segment) => <div key={segment.id} title={`${segment.name} ${segment.percent}%`} style={{ width: `${segment.width}%`, background: projectFill(segment.id) }} />)}
               </div>
               <span className={`text-xs font-semibold ${over ? "text-rose-600" : "text-slate-600"}`}>{person.total}%</span>
            </div>}
         </div>
         <div className="flex md:justify-end">
            {person.dragMode && <Link
               href={manageHref(person.userId, person.dragMode)}
               aria-label={`${person.dragMode === "move" ? "Move" : "Assign"} ${person.name} to a project`}
               className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${person.dragMode === "assign" ? "bg-primary text-white hover:brightness-90" : "border border-slate-200 text-ink hover:bg-slate-50"}`}
               data-testid={`alloc-action-${person.userId}`}
            >
               {person.dragMode === "move" ? "Move" : "Assign"}
               <span aria-hidden>→</span>
            </Link>}
         </div>
      </div>
   );
   return person.dragMode ? <DraggableCard userId={person.userId} mode={person.dragMode}>{body}</DraggableCard> : body;
}

export default function AllocationList({ people }: { people: ListPerson[] }) {
   const [query, setQuery] = useState("");
   const [sort, setSort] = useState<ListSort>("free");
   const rows = useMemo(() => visiblePeople(people, query, sort), [people, query, sort]);

   return (
      <div className="mt-4" data-testid="alloc-list">
         <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3">
            <input
               type="search"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Search name, role or project"
               aria-label="Search people"
               className="min-h-11 min-w-0 w-full flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
               data-testid="alloc-search"
            />
            <select value={sort} onChange={(event) => setSort(event.target.value as ListSort)} aria-label="Sort" className="min-h-11 rounded-lg border border-slate-200 bg-surface px-3 text-sm focus:outline-primary" data-testid="alloc-sort">
               {LIST_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
         </div>

         <p className="my-3 text-xs text-slate-500" aria-live="polite">Showing {rows.length} of {people.length} people</p>
         <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
            <div className="hidden gap-4 border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-500 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_170px_100px]">
               <span>Employee</span><span>Projects</span><span>Availability</span><span className="text-right">Action</span>
            </div>
            {rows.map((p, i) => <PersonCard key={p.userId} person={p} index={i} />)}
         </div>

         {rows.length === 0 && (
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 py-10 text-center" data-testid="alloc-empty">
               <p className="font-medium text-ink">No one matches here</p>
               <p className="mt-1 text-sm text-slate-500">{people.length === 0 ? "People appear here once they are assigned to a project or fall inside your view." : "Try a different status, discipline or search."}</p>
            </div>
         )}
      </div>
   );
}
