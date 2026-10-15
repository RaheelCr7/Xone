"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/buttonStyles";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/screen/PageHeader";
import ActiveFilters from "@/components/screen/ActiveFilters";
import EntityTile from "@/components/screen/EntityTile";
import { chipClass } from "@/components/screen/chips";
import { toneOf } from "@/components/UnitsBits";

type Kind = "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION";

export interface DepartmentTileData {
   id: number;
   name: string;
   kind: Kind | null;
   active: boolean;
   unitId: number | null;
   unitName: string | null;
   hodName: string | null;
   staff: number;
   projects: number;
   allocatedPercent: number;
   tone: string;
   kindLabel: string;
}

interface UnitInfo {
   id: number;
   name: string;
   tone: string;
}

/** Departments grouped under their unit. Creating one happens on its own screen so the unit is chosen up front. */
export default function DepartmentsTiles({ departments, units, error, notice }: { departments: DepartmentTileData[]; units: UnitInfo[]; error?: string; notice?: string }) {
   const [query, setQuery] = useState("");
   const [noHead, setNoHead] = useState(false);

   const active = departments.filter((d) => d.active);
   const needHead = active.filter((d) => !d.hodName).length;
   const filtering = noHead || query.trim() !== "";

   const visible = useMemo(() => {
      const q = query.trim().toLowerCase();
      return departments.filter((d) => {
         if (noHead && d.hodName) return false;
         return !q || d.name.toLowerCase().includes(q) || (d.hodName ?? "").toLowerCase().includes(q);
      });
   }, [departments, query, noHead]);

   const unitIds = new Set(units.map((u) => u.id));
   const sections: { key: string; unit: UnitInfo | null; items: DepartmentTileData[]; people: number }[] = [
      ...units.map((unit) => ({ key: `unit-${unit.id}`, unit, items: visible.filter((d) => d.unitId === unit.id) })),
      { key: "no-unit", unit: null, items: visible.filter((d) => d.unitId === null || !unitIds.has(d.unitId)) },
   ]
      .map((section) => ({ ...section, people: section.items.reduce((sum, d) => sum + (d.active ? d.staff : 0), 0) }))
      // While searching or filtering, hide units with nothing to show. Otherwise keep every unit so it can receive a department.
      .filter((section) => (section.unit ? !filtering || section.items.length > 0 : section.items.length > 0));

   const filters: { key: string; label: string }[] = [];
   if (noHead) filters.push({ key: "head", label: "No head" });
   if (query.trim()) filters.push({ key: "q", label: `Search: ${query.trim()}` });

   function remove(key: string) {
      if (key === "head") setNoHead(false);
      if (key === "q") setQuery("");
   }

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <PageHeader title="Departments" subtitle="Every department sits under one unit. Open one to see its people, projects and workload. One person can head more than one department.">
            <Link href="/admin/departments/new" className={buttonClass({ variant: "primary" })} data-testid="new-department-link">
               New department
            </Link>
         </PageHeader>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {notice && <div role="status" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="department-tiles-summary">
            <Summary label="Departments" value={active.length} />
            <Summary label="Units" value={units.length} />
            <Summary label="Active staff" value={active.reduce((sum, d) => sum + d.staff, 0)} />
            <Summary label={needHead > 0 ? "Need a head" : "All have a head"} value={needHead} warn={needHead > 0} />
         </div>

         <div className="mt-5 space-y-2.5 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center gap-2">
               <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search departments or heads"
                  aria-label="Search departments or heads"
                  className="w-full max-w-sm rounded-full border border-slate-200 bg-surface px-4 py-1.5 text-sm focus:border-sky-400 focus:outline-none"
               />
               <button type="button" aria-pressed={noHead} onClick={() => setNoHead((v) => !v)} className={chipClass(noHead)}>No head</button>
            </div>
            <ActiveFilters filters={filters} onRemove={remove} onClearAll={() => { setNoHead(false); setQuery(""); }} shown={visible.length} total={departments.length} />
         </div>

         <div className="mt-6 space-y-8" data-testid="department-sections">
            {sections.map((section) => {
               const tone = section.unit ? toneOf(section.unit.tone) : null;
               return (
                  <section key={section.key} aria-label={section.unit ? `${section.unit.name} departments` : "Departments with no unit"} data-testid={`department-section-${section.unit?.id ?? "none"}`}>
                     <div className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${tone ? tone.bar : "bg-slate-400"}`} aria-hidden="true" />
                        <h2 className="text-base font-semibold text-ink">{section.unit ? section.unit.name : "No unit"}</h2>
                        <span className="text-xs text-slate-500">
                           {section.items.length} {section.items.length === 1 ? "department" : "departments"} · {section.people} {section.people === 1 ? "person" : "people"}
                        </span>
                        <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
                        {section.unit && (
                           <Link href={`/admin/departments/new?unit=${section.unit.id}`} className="text-xs font-medium text-primary hover:underline">
                              Add department
                           </Link>
                        )}
                     </div>
                     {section.unit === null && <p className="mt-1 text-xs text-amber-700">These departments have no unit yet. Open one and choose its unit.</p>}

                     <div className="stagger mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="department-tiles">
                        {section.items.map((department) => (
                           <EntityTile
                              key={department.id}
                              href={`/admin/departments/${department.id}`}
                              testId={`department-tile-${department.id}`}
                              tone={department.tone}
                              title={department.name}
                              subtitle={`${department.kindLabel}${department.active ? "" : " · Inactive"}`}
                              dimmed={!department.active}
                              lead={
                                 department.hodName ? (
                                    <>
                                       <Avatar name={department.hodName} size={20} />
                                       <span className="truncate">{department.hodName}</span>
                                    </>
                                 ) : (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">No head set</span>
                                 )
                              }
                              left={{ value: department.staff, label: "people" }}
                              right={{ value: department.projects, label: "projects" }}
                              percent={department.allocatedPercent}
                              percentLabel={`${department.allocatedPercent}% allocated`}
                           />
                        ))}
                        {section.unit && !filtering && (
                           <Link
                              href={`/admin/departments/new?unit=${section.unit.id}`}
                              className="flex min-h-[8rem] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 text-sm font-medium text-primary transition hover:border-primary hover:bg-primary-soft"
                              data-testid={`add-department-${section.unit.id}`}
                           >
                              <span aria-hidden="true" className="text-xl leading-none">+</span>
                              Add to {section.unit.name}
                           </Link>
                        )}
                     </div>
                  </section>
               );
            })}
            {sections.length === 0 && (
               <Card>
                  <p className="text-sm text-slate-500">{departments.length === 0 ? "No departments yet. Use New department to add the first one." : "No department matches. Clear the filters."}</p>
               </Card>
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
