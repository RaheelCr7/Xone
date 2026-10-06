"use client";

import { useMemo, useState } from "react";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/screen/PageHeader";
import ActiveFilters from "@/components/screen/ActiveFilters";
import EntityTile from "@/components/screen/EntityTile";
import { chipClass } from "@/components/screen/chips";

type FormAction = (formData: FormData) => void | Promise<void>;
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

export default function DepartmentsTiles({ departments, units, error, createAction }: { departments: DepartmentTileData[]; units: { id: number; name: string }[]; error?: string; createAction: FormAction }) {
   const [query, setQuery] = useState("");
   const [unit, setUnit] = useState<"ALL" | "NONE" | number>("ALL");
   const [noHead, setNoHead] = useState(false);
   const [creating, setCreating] = useState(false);

   const active = departments.filter((d) => d.active);
   const needHead = active.filter((d) => !d.hodName).length;

   const visible = useMemo(() => {
      const q = query.trim().toLowerCase();
      return departments.filter((d) => {
         if (unit === "NONE" ? d.unitId !== null : unit !== "ALL" && d.unitId !== unit) return false;
         if (noHead && d.hodName) return false;
         return !q || d.name.toLowerCase().includes(q) || (d.hodName ?? "").toLowerCase().includes(q);
      });
   }, [departments, query, unit, noHead]);

   const filters: { key: string; label: string }[] = [];
   if (unit !== "ALL") filters.push({ key: "unit", label: `Unit: ${unit === "NONE" ? "No unit" : units.find((u) => u.id === unit)?.name ?? ""}` });
   if (noHead) filters.push({ key: "head", label: "No head" });
   if (query.trim()) filters.push({ key: "q", label: `Search: ${query.trim()}` });

   function remove(key: string) {
      if (key === "unit") setUnit("ALL");
      if (key === "head") setNoHead(false);
      if (key === "q") setQuery("");
   }

   const countFor = (id: number) => departments.filter((d) => d.unitId === id).length;

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <PageHeader title="Departments" subtitle="Open a department to see its people, projects and workload. One person can head more than one department.">
            <Button type="button" onClick={() => setCreating((v) => !v)}>{creating ? "Close" : "New department"}</Button>
         </PageHeader>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="department-tiles-summary">
            <Summary label="Departments" value={active.length} />
            <Summary label="Active staff" value={active.reduce((sum, d) => sum + d.staff, 0)} />
            <Summary label="Active projects" value={active.reduce((sum, d) => sum + d.projects, 0)} />
            <Summary label={needHead > 0 ? "Need a head" : "All have a head"} value={needHead} warn={needHead > 0} />
         </div>

         {creating && (
            <form action={createAction} className="animate-pop-in mt-4 flex flex-wrap gap-2 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]">
               <input name="name" required autoFocus placeholder="Department name, for example Quality assurance" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm" />
               <Button type="submit">Create department</Button>
            </form>
         )}

         <div className="mt-5 space-y-2.5 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]">
            <input
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               placeholder="Search departments or heads"
               aria-label="Search departments or heads"
               className="w-full max-w-sm rounded-full border border-slate-200 bg-surface px-4 py-1.5 text-sm focus:border-sky-400 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by unit">
               <span className="w-16 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unit</span>
               <button type="button" aria-pressed={unit === "ALL"} onClick={() => setUnit("ALL")} className={chipClass(unit === "ALL")}>All units</button>
               {units.map((u) => (
                  <button key={u.id} type="button" aria-pressed={unit === u.id} onClick={() => setUnit(u.id)} className={chipClass(unit === u.id)}>{u.name} ({countFor(u.id)})</button>
               ))}
               <button type="button" aria-pressed={noHead} onClick={() => setNoHead((v) => !v)} className={`${chipClass(noHead)} ml-2`}>No head</button>
            </div>
            <ActiveFilters filters={filters} onRemove={remove} onClearAll={() => { setUnit("ALL"); setNoHead(false); setQuery(""); }} shown={visible.length} total={departments.length} />
         </div>

         <div className="stagger mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="department-tiles">
            {visible.map((department) => (
               <EntityTile
                  key={department.id}
                  href={`/admin/departments/${department.id}`}
                  testId={`department-tile-${department.id}`}
                  tone={department.tone}
                  title={department.name}
                  subtitle={`${department.kindLabel}${department.unitName ? ` · ${department.unitName}` : ""}${department.active ? "" : " · Inactive"}`}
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
            {visible.length === 0 && (
               <Card className="sm:col-span-2 lg:col-span-3">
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
