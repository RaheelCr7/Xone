"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/buttonStyles";
import {
   DEMAND_SORTS,
   DEMAND_TABS,
   PRIORITY_TEXT,
   STATUS_TEXT,
   dueInfo,
   filterDemand,
   gapOf,
   groupByProject,
   isOpen,
   reviewLabel,
   sortDemand,
   summarise,
   tabCounts,
   type DemandPriority,
   type DemandRequest,
   type DemandSort,
   type DemandTab,
   type DemandTile,
} from "@/lib/demandView";

const PRIORITY_CLASS: Record<DemandPriority, string> = {
   CRITICAL: "bg-rose-100 text-rose-700",
   HIGH: "bg-amber-100 text-amber-700",
   MEDIUM: "bg-slate-100 text-slate-600",
   LOW: "bg-slate-100 text-slate-600",
};

const TONE_CLASS = { late: "bg-rose-100 text-rose-700", soon: "bg-amber-100 text-amber-700", calm: "" } as const;

function shortDate(iso: string) {
   return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function dateRange(from: string, until: string) {
   const sameYear = from.slice(0, 4) === until.slice(0, 4);
   const fmt = (iso: string, withYear: boolean) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
   return `${fmt(from, !sameYear)} to ${fmt(until, true)}`;
}

function RequestCard({ r, todayIso, index }: { r: DemandRequest; todayIso: string; index: number }) {
   const due = dueInfo(r, todayIso);
   const pct = r.needed > 0 ? Math.min(100, Math.round((r.filled / r.needed) * 100)) : 0;
   const open = isOpen(r);
   const gap = gapOf(r);
   const statusClass = r.status === "FULFILLED" ? "bg-emerald-100 text-emerald-700" : r.status === "REJECTED" || r.status === "CANCELLED" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600";
   return (
      <li className="animate-row-in rounded-xl border border-slate-200 bg-surface px-4 py-3 transition-colors hover:border-slate-300" style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }} data-testid={`demand-card-${r.id}`}>
         <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-[200px] flex-1">
               <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-base font-semibold text-ink">{r.projectName}</span>
                  {r.teamName && <span className="text-xs text-slate-400">{r.teamName}</span>}
               </div>
               <p className="text-sm text-slate-600">
                  {r.needed} × {r.role ?? "Any role"} at {r.allocationPercentage}% · {dateRange(r.from, r.until)}
               </p>
               <p className="text-xs text-slate-400">Asked by {r.requestedBy}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
               <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${PRIORITY_CLASS[r.priority]}`}>{PRIORITY_TEXT[r.priority]}</span>
               <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClass}`}>{STATUS_TEXT[r.status]}</span>
               {due && (due.tone === "calm" ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">From {shortDate(r.from)}</span> : <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${TONE_CLASS[due.tone]}`}>{due.text}</span>)}
            </div>
         </div>

         <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Filled">
               <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="whitespace-nowrap text-sm text-slate-600">{r.filled} of {r.needed} filled</span>
         </div>

         <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
               {r.skills.map((s) => <span key={s} className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-500">{s}</span>)}
               {open && gap > 0 && r.benchMatches !== null && (
                  r.benchMatches > 0
                     ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-700" data-testid={`bench-hint-${r.id}`}>{r.benchMatches} on bench could fit</span>
                     : <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500" data-testid={`bench-hint-${r.id}`}>No bench match</span>
               )}
               {r.proposed > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">{r.proposed} proposed</span>}
            </div>
            <Link href={`/admin/resource-demand/${r.id}`} className={buttonClass({ variant: open ? "primary" : "secondary", size: "sm" })} data-testid={`review-${r.id}`}>
               {reviewLabel(r)} →
            </Link>
         </div>
      </li>
   );
}

export default function DemandView({ requests, todayIso }: { requests: DemandRequest[]; todayIso: string }) {
   const counts = useMemo(() => tabCounts(requests), [requests]);
   const [tab, setTab] = useState<DemandTab>(() => DEMAND_TABS.find((t) => counts[t.key] > 0)?.key ?? "action");
   const [tile, setTile] = useState<DemandTile | null>(null);
   const [priority, setPriority] = useState<DemandPriority | null>(null);
   const [query, setQuery] = useState("");
   const [sort, setSort] = useState<DemandSort>("due");
   const [byProject, setByProject] = useState(false);

   const summary = useMemo(() => summarise(requests, todayIso), [requests, todayIso]);
   const rows = useMemo(() => sortDemand(filterDemand(requests, { tab, tile, priority, query, todayIso }), sort, todayIso), [requests, tab, tile, priority, query, sort, todayIso]);
   const groups = useMemo(() => (byProject ? groupByProject(rows) : []), [byProject, rows]);

   const tiles: { key: DemandTile | "all"; label: string; value: number; testid: string }[] = [
      { key: "all", label: "Open requests", value: summary.open, testid: "tile-open" },
      { key: "crit", label: "Critical", value: summary.critical, testid: "tile-critical" },
      { key: "unmet", label: "People still needed", value: summary.stillNeeded, testid: "tile-unmet" },
      { key: "soon", label: "Needed within 14 days", value: summary.dueSoon, testid: "tile-soon" },
      { key: "bench", label: "Can fill from bench", value: summary.benchFillable, testid: "tile-bench" },
   ];

   return (
      <div className="mt-5" data-testid="demand-view">
         <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((t) => {
               const active = t.key !== "all" && tile === t.key;
               return (
                  <button
                     key={t.key}
                     type="button"
                     aria-pressed={active}
                     onClick={() => setTile(t.key === "all" || tile === t.key ? null : t.key)}
                     className={`rounded-xl border-[1.5px] px-4 py-3 text-left transition ${active ? "border-primary bg-primary-soft" : "border-transparent bg-slate-50 hover:border-slate-200"}`}
                     data-testid={t.testid}
                  >
                     <p className="text-xs text-slate-500">{t.label}</p>
                     <p className="mt-0.5 text-2xl font-semibold text-ink">{t.value}</p>
                  </button>
               );
            })}
         </div>

         <div role="tablist" aria-label="Request status" className="mt-6 flex flex-wrap border-b border-slate-200" data-testid="demand-tabs">
            {DEMAND_TABS.map((t) => {
               const selected = !tile && tab === t.key;
               return (
                  <button
                     key={t.key}
                     type="button"
                     role="tab"
                     aria-selected={selected}
                     onClick={() => { setTab(t.key); setTile(null); }}
                     className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${selected ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                  >
                     {t.label} <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">{counts[t.key]}</span>
                  </button>
               );
            })}
         </div>

         <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
               type="search"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Search project, team lead, role or skill"
               aria-label="Search requests"
               className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm"
               data-testid="demand-search"
            />
            <select value={sort} onChange={(event) => setSort(event.target.value as DemandSort)} aria-label="Sort" className="rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm" data-testid="demand-sort">
               {DEMAND_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Layout">
               {[{ v: false, l: "List" }, { v: true, l: "By project" }].map((o) => (
                  <button
                     key={o.l}
                     type="button"
                     aria-pressed={byProject === o.v}
                     onClick={() => setByProject(o.v)}
                     className={`px-3 py-2 text-sm transition ${byProject === o.v ? "bg-primary-soft font-medium text-primary" : "text-slate-500 hover:text-slate-800"}`}
                     data-testid={o.v ? "demand-by-project" : "demand-as-list"}
                  >
                     {o.l}
                  </button>
               ))}
            </div>
         </div>

         <div className="mt-3 flex flex-wrap gap-1.5" data-testid="demand-priorities">
            {([null, "CRITICAL", "HIGH", "MEDIUM", "LOW"] as (DemandPriority | null)[]).map((p) => (
               <button
                  key={p ?? "any"}
                  type="button"
                  aria-pressed={priority === p}
                  onClick={() => setPriority(p)}
                  className={`rounded-full border px-3 py-1 text-xs transition ${priority === p ? "border-primary bg-primary-soft text-primary" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}
               >
                  {p ? PRIORITY_TEXT[p] : "Any priority"}
               </button>
            ))}
         </div>

         {byProject ? (
            <div data-testid="demand-list">
               {groups.map((g) => (
                  <section key={g.projectName} className="mt-5">
                     <div className="mb-2 flex items-baseline justify-between">
                        <h2 className="text-sm font-semibold text-ink">{g.projectName}</h2>
                        <span className="text-xs text-slate-400">{g.requests.length} {g.requests.length === 1 ? "request" : "requests"} · {g.stillNeeded} still needed</span>
                     </div>
                     <ul className="space-y-2">{g.requests.map((r, i) => <RequestCard key={r.id} r={r} todayIso={todayIso} index={i} />)}</ul>
                  </section>
               ))}
            </div>
         ) : (
            <ul className="mt-4 space-y-2" data-testid="demand-list">
               {rows.map((r, i) => <RequestCard key={r.id} r={r} todayIso={todayIso} index={i} />)}
            </ul>
         )}

         {rows.length === 0 && (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-10 text-center" data-testid="demand-empty">
               <p className="font-medium text-ink">{requests.length === 0 ? "No resource requests yet" : "Nothing here"}</p>
               <p className="mt-1 text-sm text-slate-500">
                  {requests.length === 0 ? "New requests from Team Leads will appear here for review." : "No requests match these filters."}
               </p>
            </div>
         )}
      </div>
   );
}
