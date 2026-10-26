"use client";
import { projectFill } from "@/lib/project/colors";

import { useMemo, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import { DraggableCard, manageHref } from "@/components/resourceDnd";
import { LIST_SORTS, barSegments, visiblePeople, type ListPerson, type ListSort, type ListStatus } from "@/lib/allocationList";

const STATUS_VARIANT: Record<ListStatus, "success" | "warning" | "danger" | "neutral"> = {
   BENCH: "success",
   PARTIALLY_AVAILABLE: "warning",
   FULLY_ALLOCATED: "neutral",
   OVERALLOCATED: "danger",
};

const STATUS_TEXT: Record<ListStatus, string> = {
   BENCH: "On bench",
   PARTIALLY_AVAILABLE: "Partly free",
   FULLY_ALLOCATED: "Fully allocated",
   OVERALLOCATED: "Over allocated",
};

function PersonCard({ person, index }: { person: ListPerson; index: number }) {
   const segments = barSegments(person);
   const over = person.total > 100;
   const body = (
      <div className="animate-row-in rounded-xl border border-slate-200 bg-surface px-4 py-3 transition-colors hover:border-slate-300" style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }} data-testid={`alloc-card-${person.userId}`}>
         <div className="flex items-center gap-3">
            <Avatar name={person.name} size={36} />
            <div className="min-w-0 flex-1">
               <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/resources/${person.userId}`} className="font-medium text-ink hover:text-primary">{person.name}</Link>
                  {person.shared && <Badge variant="warning">Shared</Badge>}
               </div>
               <p className="truncate text-xs text-slate-500">{[person.role, person.discipline].filter(Boolean).join(" · ") || "—"}</p>
            </div>
            {person.status === "BENCH" && person.requiresProject === false
               ? <Badge variant="neutral">No project needed</Badge>
               : <Badge variant={STATUS_VARIANT[person.status]}>{STATUS_TEXT[person.status]}</Badge>}
         </div>

         <div className="mt-3 flex items-center gap-3">
            <div className="flex h-2 flex-1 overflow-hidden rounded-full border border-slate-200 bg-slate-50" role="img" aria-label={`${person.total}% allocated`}>
               {segments.map((s) => <div key={s.id} title={`${s.name} ${s.percent}%`} style={{ width: `${s.width}%`, background: projectFill(s.id) }} />)}
            </div>
            <span className="whitespace-nowrap text-sm">
               <span className={`font-semibold ${over ? "text-rose-600" : "text-ink"}`}>{person.total}%</span>
               <span className="text-slate-500"> · {person.free}% free</span>
            </span>
         </div>

         <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {person.projects.length === 0 && <span className="text-xs text-slate-400">Not on any project</span>}
            {person.projects.map((p) => (
               <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-0.5 text-xs text-ink">
                  <span className="h-2 w-2 rounded-full" style={{ background: projectFill(p.id) }} aria-hidden />
                  {p.name} {p.percent}%
               </span>
            ))}
            {person.leave && <Badge variant={person.leave.tone}>{person.leave.label}</Badge>}
            <span className="flex-1" />
            {person.dragMode && (
               <Link
                  href={manageHref(person.userId, person.dragMode)}
                  aria-label={`${person.dragMode === "move" ? "Move" : "Assign"} ${person.name} to a project`}
                  className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  data-testid={`alloc-action-${person.userId}`}
               >
                  {person.dragMode === "move" ? "Move" : "Assign"}
               </Link>
            )}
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
         <div className="flex flex-wrap items-center gap-2">
            <input
               type="search"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Search name, role or project"
               aria-label="Search people"
               className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm"
               data-testid="alloc-search"
            />
            <select value={sort} onChange={(event) => setSort(event.target.value as ListSort)} aria-label="Sort" className="rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm" data-testid="alloc-sort">
               {LIST_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
         </div>

         <div className="mt-3 space-y-2">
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
