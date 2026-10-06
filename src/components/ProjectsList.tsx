"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Card from "@/components/ui/Card";
import ActiveFilters from "@/components/screen/ActiveFilters";
import EntityTile from "@/components/screen/EntityTile";
import { chipClass } from "@/components/screen/chips";
import { useStoredChoice } from "@/lib/useStoredChoice";
import { buttonClass } from "@/components/ui/buttonStyles";
import type { HealthGroup } from "@/lib/projectHealth";

export interface ProjectCardData {
   id: number;
   code: string;
   name: string;
   client: string | null;
   status: string;
   statusLabel: string;
   dm: string | null;
   pm: string | null;
   teamLeadCount: number;
   people: string[];
   dates: string;
   percent: number;
   note: string;
   group: HealthGroup;
   reasons: string[];
   unitId: number | null;
   unitName: string | null;
   unitTone: string;
   allocatedPercent: number;
}

interface UnitOption {
   id: number;
   name: string;
   tone: string;
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   PLANNED: "neutral",
   ACTIVE: "success",
   ON_HOLD: "warning",
   COMPLETED: "neutral",
   CANCELLED: "danger",
};

const STATUSES = [
   { key: "ALL", label: "All" },
   { key: "ACTIVE", label: "Active" },
   { key: "PLANNED", label: "Planned" },
   { key: "ON_HOLD", label: "On hold" },
   { key: "DONE", label: "Finished" },
] as const;

type SortKey = "name" | "unit" | "status" | "people" | "allocation";
const PAGE_SIZE = 25;
const VIEWS = ["table", "tiles"] as const;

export default function ProjectsList({ projects, units }: { projects: ProjectCardData[]; units: UnitOption[] }) {
   const [query, setQuery] = useState("");
   const [unit, setUnit] = useState<"ALL" | number>("ALL");
   const [status, setStatus] = useState<(typeof STATUSES)[number]["key"]>("ALL");
   const [attentionOnly, setAttentionOnly] = useState(false);
   const [sortKey, setSortKey] = useState<SortKey>("name");
   const [sortDir, setSortDir] = useState<1 | -1>(1);
   const [shown, setShown] = useState(PAGE_SIZE);
   const [view, setView] = useStoredChoice<(typeof VIEWS)[number]>("xone-projects-view", "table", VIEWS);

   const q = query.trim().toLowerCase();
   const filtered = useMemo(
      () =>
         projects.filter((p) => {
            if (unit !== "ALL" && p.unitId !== unit) return false;
            if (status === "DONE" ? p.status !== "COMPLETED" && p.status !== "CANCELLED" : status !== "ALL" && p.status !== status) return false;
            if (attentionOnly && p.group !== "attention") return false;
            return (
               !q ||
               p.name.toLowerCase().includes(q) ||
               p.code.toLowerCase().includes(q) ||
               (p.client ?? "").toLowerCase().includes(q) ||
               (p.dm ?? "").toLowerCase().includes(q) ||
               (p.pm ?? "").toLowerCase().includes(q) ||
               p.people.some((n) => n.toLowerCase().includes(q))
            );
         }),
      [projects, q, unit, status, attentionOnly],
   );

   const sorted = useMemo(() => {
      const keyOf = (p: ProjectCardData) => (sortKey === "name" ? p.name : sortKey === "unit" ? p.unitName ?? "" : sortKey === "status" ? p.statusLabel : sortKey === "people" ? p.people.length : p.allocatedPercent);
      return [...filtered].sort((a, b) => {
         const x = keyOf(a);
         const y = keyOf(b);
         return (x > y ? 1 : x < y ? -1 : 0) * sortDir;
      });
   }, [filtered, sortKey, sortDir]);
   const page = sorted.slice(0, shown);

   const needAttention = projects.filter((p) => p.group === "attention").length;
   const active = projects.filter((p) => p.status === "ACTIVE").length;
   const planned = projects.filter((p) => p.status === "PLANNED").length;

   const filters: { key: string; label: string }[] = [];
   if (unit !== "ALL") filters.push({ key: "unit", label: `Unit: ${units.find((u) => u.id === unit)?.name ?? ""}` });
   if (status !== "ALL") filters.push({ key: "status", label: `Status: ${STATUSES.find((s) => s.key === status)?.label}` });
   if (attentionOnly) filters.push({ key: "attention", label: "Needs attention" });
   if (q) filters.push({ key: "q", label: `Search: ${query.trim()}` });
   function remove(key: string) {
      setShown(PAGE_SIZE);
      if (key === "unit") setUnit("ALL");
      if (key === "status") setStatus("ALL");
      if (key === "attention") setAttentionOnly(false);
      if (key === "q") setQuery("");
   }
   function sortBy(key: SortKey) {
      if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
      else {
         setSortKey(key);
         setSortDir(1);
      }
   }
   const arrow = (key: SortKey) => (sortKey === key ? (sortDir === 1 ? " ↑" : " ↓") : "");

   return (
      <div>
         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="project-summary">
            <Summary label="Projects" value={projects.length} />
            <Summary label="Active" value={active} />
            <Summary label="Planned" value={planned} />
            <Summary label={needAttention > 0 ? "Need attention" : "All on track"} value={needAttention} warn={needAttention > 0} />
         </div>

         <div className="mt-4 space-y-2.5 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center gap-2">
               <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setShown(PAGE_SIZE); }}
                  placeholder="Search by project, client or person"
                  aria-label="Search projects"
                  className="min-w-[14rem] flex-1 rounded-full border border-slate-200 bg-surface px-4 py-1.5 text-sm focus:border-sky-400 focus:outline-none sm:max-w-sm"
               />
               <div className="ml-auto flex gap-1" role="group" aria-label="View">
                  {VIEWS.map((v) => (
                     <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={chipClass(view === v)}>{v === "table" ? "Table" : "Tiles"}</button>
                  ))}
               </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by unit">
               <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unit</span>
               <button type="button" aria-pressed={unit === "ALL"} onClick={() => { setUnit("ALL"); setShown(PAGE_SIZE); }} className={chipClass(unit === "ALL")}>All units</button>
               {units.map((u) => (
                  <button key={u.id} type="button" aria-pressed={unit === u.id} onClick={() => { setUnit(u.id); setShown(PAGE_SIZE); }} className={chipClass(unit === u.id)}>
                     {u.name} ({projects.filter((p) => p.unitId === u.id).length})
                  </button>
               ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
               <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Status</span>
               {STATUSES.map((s) => (
                  <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => { setStatus(s.key); setShown(PAGE_SIZE); }} className={chipClass(status === s.key)}>{s.label}</button>
               ))}
               <button type="button" aria-pressed={attentionOnly} onClick={() => { setAttentionOnly((v) => !v); setShown(PAGE_SIZE); }} className={`${chipClass(attentionOnly)} ml-2`}>Needs attention</button>
            </div>
            <ActiveFilters filters={filters} onRemove={remove} onClearAll={() => { setUnit("ALL"); setStatus("ALL"); setAttentionOnly(false); setQuery(""); setShown(PAGE_SIZE); }} shown={filtered.length} total={projects.length} />
         </div>

         {view === "tiles" ? (
            <div className="stagger mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="project-tiles">
               {page.map((p) => (
                  <EntityTile
                     key={p.id}
                     href={`/admin/projects/${p.id}`}
                     testId="project-card"
                     tone={p.unitTone}
                     title={p.name}
                     subtitle={`${p.code}${p.client ? ` · ${p.client}` : ""} · ${p.statusLabel}`}
                     lead={<span className="truncate">{p.unitName ?? "No unit"} · Dev manager: {p.dm ?? "not set"}{p.reasons.length > 0 ? ` · ${p.reasons[0]}` : ""}</span>}
                     left={{ value: p.people.length, label: "people" }}
                     right={{ value: p.teamLeadCount, label: p.teamLeadCount === 1 ? "team lead" : "team leads" }}
                     percent={p.allocatedPercent}
                     percentLabel={`${p.allocatedPercent}% allocated`}
                  />
               ))}
            </div>
         ) : (
            <Card className="mt-4 !p-0">
               <table className="w-full text-left text-sm" data-testid="project-table">
                  <thead>
                     <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                        <th className="px-4 py-3 font-medium"><button type="button" onClick={() => sortBy("name")} className="uppercase tracking-wide hover:text-ink">Project{arrow("name")}</button></th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("unit")} className="uppercase tracking-wide hover:text-ink">Unit{arrow("unit")}</button></th>
                        <th className="px-4 py-3 font-medium"><button type="button" onClick={() => sortBy("status")} className="uppercase tracking-wide hover:text-ink">Status{arrow("status")}</button></th>
                        <th className="hidden px-4 py-3 font-medium lg:table-cell">Dev manager</th>
                        <th className="hidden px-4 py-3 font-medium lg:table-cell">Team leads</th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("people")} className="uppercase tracking-wide hover:text-ink">People{arrow("people")}</button></th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell"><button type="button" onClick={() => sortBy("allocation")} className="uppercase tracking-wide hover:text-ink">Allocated{arrow("allocation")}</button></th>
                     </tr>
                  </thead>
                  <tbody>
                     {page.map((p) => (
                        <tr key={p.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60" data-testid="project-card">
                           <td className="px-4 py-3">
                              <Link href={`/admin/projects/${p.id}`} className="block min-w-0">
                                 <span className="block truncate font-medium text-ink hover:text-primary">{p.name}</span>
                                 <span className="block truncate text-xs text-slate-400"><span className="font-mono">{p.code}</span>{p.client ? ` · ${p.client}` : ""}</span>
                                 {p.reasons.length > 0 && <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">{p.reasons[0]}{p.reasons.length > 1 ? ` +${p.reasons.length - 1}` : ""}</span>}
                              </Link>
                           </td>
                           <td className="hidden px-4 py-3 md:table-cell">{p.unitName ?? <span className="text-slate-400">—</span>}</td>
                           <td className="px-4 py-3"><Badge variant={STATUS_VARIANT[p.status] ?? "neutral"}>{p.statusLabel}</Badge></td>
                           <td className="hidden px-4 py-3 lg:table-cell">{p.dm ?? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Not set</span>}</td>
                           <td className="hidden px-4 py-3 lg:table-cell">
                              {p.teamLeadCount > 0 ? p.teamLeadCount : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">None</span>}
                           </td>
                           <td className="hidden px-4 py-3 md:table-cell">
                              <span className="flex items-center">
                                 {p.people.slice(0, 3).map((name, i) => <span key={name} className={i > 0 ? "-ml-2" : ""}><Avatar name={name} size={24} /></span>)}
                                 <span className="ml-1.5 text-xs text-slate-500">{p.people.length}</span>
                              </span>
                           </td>
                           <td className="hidden px-4 py-3 md:table-cell">
                              <span className="flex items-center gap-2">
                                 <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${p.allocatedPercent}% allocated`}>
                                    <span className="block h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, p.allocatedPercent)}%` }} />
                                 </span>
                                 <span className="text-xs text-slate-500">{p.allocatedPercent}%</span>
                              </span>
                           </td>
                        </tr>
                     ))}
                  </tbody>
               </table>
               {filtered.length === 0 && <p className="px-5 py-6 text-sm text-slate-400">{projects.length === 0 ? "No projects yet. Create a project, then set its Development Manager and Team Leads." : "No project matches these filters."}</p>}
            </Card>
         )}
         {filtered.length === 0 && view === "tiles" && <p className="mt-4 rounded-2xl bg-surface px-5 py-6 text-sm text-slate-400">{projects.length === 0 ? "No projects yet." : "No project matches these filters."}</p>}

         <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>Showing {page.length} of {filtered.length}</span>
            {sorted.length > page.length && (
               <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)} className={buttonClass({ variant: "outline", size: "sm" })}>Show {Math.min(PAGE_SIZE, sorted.length - page.length)} more</button>
            )}
         </div>
      </div>
   );
}

function Summary({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
   return (
      <div className={`rounded-2xl p-4 shadow-[var(--shadow-card)] ${warn ? "bg-amber-50" : "bg-surface"}`}>
         <p className={`text-xs font-medium ${warn ? "text-amber-700" : "text-slate-500"}`}>{label}</p>
         <p className={`tabular mt-1 text-3xl font-bold tracking-tight ${warn ? "text-amber-700" : "text-ink"}`}>{value}</p>
      </div>
   );
}
