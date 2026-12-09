"use client";
import { SCORING_ENABLED } from "@/lib/features";

import { useMemo, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import WarningBadge from "@/components/WarningBadge";
import { buttonClass } from "@/components/ui/buttonStyles";
import { DraggableCard, DropStrip, ProjectDropChip } from "@/components/resourceDnd";
import { RESOURCE_GROUPS, type ResourceGroup } from "@/lib/resourceGroups";
import {
   BENCH_SORTS,
   LONG_WAIT_DAYS,
   benchWaitText,
   daysOnBench,
   departmentsOf,
   filterBench,
   sortBench,
   summarise,
   type BenchPerson,
   type BenchSort,
} from "@/lib/benchView";

interface Props {
   people: BenchPerson[];
   projects: { id: number; name: string }[];
   canAssign: boolean;
   todayIso: string;
   initialGroup: ResourceGroup;
   staffRoleLabel: string;
}

function shortDate(iso: string) {
   return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export default function BenchView({ people, projects, canAssign, todayIso, initialGroup, staffRoleLabel }: Props) {
   const [group, setGroup] = useState<ResourceGroup>(initialGroup);
   const [department, setDepartment] = useState<string | null>(null);
   const [query, setQuery] = useState("");
   const [sort, setSort] = useState<BenchSort>("since");

   const summary = useMemo(() => summarise(people, todayIso), [people, todayIso]);
   const inGroup = useMemo(() => people.filter((p) => p.group === group), [people, group]);
   const departments = useMemo(() => departmentsOf(inGroup), [inGroup]);
   const activeDepartment = department && departments.includes(department) ? department : null;
   const rows = useMemo(() => sortBench(filterBench(people, { group, department: activeDepartment, query }), sort, todayIso), [people, group, activeDepartment, query, sort, todayIso]);
   const groupLabel = RESOURCE_GROUPS.find((g) => g.key === group)?.label ?? "";

   const tiles: { label: string; value: string; note?: string; testid: string }[] = [
      { label: "On the bench", value: String(summary.total), testid: "tile-total" },
      { label: "Longest waiting", value: summary.longest ? `${summary.longest.days} ${summary.longest.days === 1 ? "day" : "days"}` : "-", note: summary.longest?.name, testid: "tile-longest" },
      { label: "KPI warnings", value: String(summary.warnings), testid: "tile-warnings" },
      { label: `Waiting over ${LONG_WAIT_DAYS} days`, value: String(summary.longWaits), testid: "tile-long" },
   ];

   return (
      <div className="mt-5" data-testid="bench-view">
         <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {tiles.map((t) => (
               <div key={t.label} className="rounded-xl bg-slate-50 px-4 py-3" data-testid={t.testid}>
                  <p className="text-xs text-slate-500">{t.label}</p>
                  <p className="mt-0.5 text-2xl font-semibold text-ink">{t.value}</p>
                  {t.note && <p className="truncate text-xs text-slate-400">{t.note}</p>}
               </div>
            ))}
         </div>

         <div role="tablist" aria-label="Bench groups" className="mt-6 flex flex-wrap border-b border-slate-200" data-testid="bench-tabs">
            {RESOURCE_GROUPS.map((g) => (
               <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={group === g.key}
                  title={g.hint}
                  onClick={() => setGroup(g.key)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${group === g.key ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}
               >
                  {g.label} <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">{people.filter((p) => p.group === g.key).length}</span>
               </button>
            ))}
         </div>

         <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
               type="search"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Search name, role, manager or last project"
               aria-label="Search the bench"
               className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm"
               data-testid="bench-search"
            />
            <select value={sort} onChange={(event) => setSort(event.target.value as BenchSort)} aria-label="Sort" className="rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm" data-testid="bench-sort">
               {BENCH_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
         </div>

         {departments.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-1.5" data-testid="bench-departments">
               {[null, ...departments].map((d) => (
                  <button
                     key={d ?? "all"}
                     type="button"
                     onClick={() => setDepartment(d)}
                     aria-pressed={activeDepartment === d}
                     className={`rounded-full border px-3 py-1 text-xs transition ${activeDepartment === d ? "border-primary bg-primary-soft text-primary" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}
                  >
                     {d ?? "All departments"}
                  </button>
               ))}
            </div>
         )}

         {canAssign && projects.length > 0 && (
            <DropStrip hint="Drag a person onto a project to open the assign form. Nothing is saved until you confirm there. Or use the Assign button.">
               {projects.map((p) => <ProjectDropChip key={p.id} projectId={p.id}>{p.name}</ProjectDropChip>)}
            </DropStrip>
         )}

         <ul className="mt-4 space-y-2" data-testid="bench-list">
            {rows.map((p, index) => {
               const days = daysOnBench(p.benchSince, todayIso);
               const long = days !== null && days > LONG_WAIT_DAYS;
               const card = (
                  <>
                     <Avatar name={p.name} size={36} />
                     <div className="min-w-[160px] flex-1">
                        <Link href={`/resources/${p.id}`} className="font-medium text-ink hover:text-sky-700">{p.name}</Link>
                        <p className="text-sm text-slate-500">{[p.staffRole, p.department].filter(Boolean).join(" · ") || "-"}</p>
                        <p className="text-xs text-slate-400">{p.manager ? `Reports to ${p.manager}` : "No manager set"}</p>
                     </div>
                     <div className="min-w-[130px] text-sm">
                        <p className="text-slate-600">Last: {p.lastProject ?? "No project yet"}</p>
                        {p.benchSince && <p className="text-xs text-slate-400">Free since {shortDate(p.benchSince)}</p>}
                     </div>
                     <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${long ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{benchWaitText(days)}</span>
                     {SCORING_ENABLED && <WarningBadge status={p.kpi} />}
                     {canAssign && <Link href={`/resources/${p.id}?manage=assign`} className={buttonClass({ variant: "secondary", size: "sm" })}>Assign →</Link>}
                  </>
               );
               const className = "animate-row-in flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-surface px-3 py-3 transition-colors hover:border-slate-300";
               return (
                  <li key={p.id} style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }} data-testid={`bench-row-${p.id}`}>
                     {canAssign ? <DraggableCard userId={p.id} mode="assign" className={className}>{card}</DraggableCard> : <div className={className}>{card}</div>}
                  </li>
               );
            })}
         </ul>

         {rows.length === 0 && (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-10 text-center" data-testid="bench-empty">
               <p className="font-medium text-ink">{inGroup.length === 0 ? "Nobody on the bench here" : "No one matches"}</p>
               <p className="mt-1 text-sm text-slate-500">
                  {inGroup.length === 0 ? `Everyone in ${groupLabel} is allocated.` : "Try a different search or department."}
               </p>
            </div>
         )}
         <p className="mt-4 text-xs text-slate-400">{staffRoleLabel}</p>
      </div>
   );
}
