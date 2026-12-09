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

/** Departments are the organisation's resource groups. */
export default function DepartmentsTiles({ departments, error, notice, canCreate = true }: { canCreate?: boolean; departments: DepartmentTileData[]; error?: string; notice?: string }) {
   const [query, setQuery] = useState("");
   const [noHead, setNoHead] = useState(false);

   const active = departments.filter((d) => d.active);
   const needHead = active.filter((d) => !d.hodName).length;

   const visible = useMemo(() => {
      const q = query.trim().toLowerCase();
      return departments.filter((d) => {
         if (noHead && d.hodName) return false;
         return !q || d.name.toLowerCase().includes(q) || (d.hodName ?? "").toLowerCase().includes(q);
      });
   }, [departments, query, noHead]);

   const filters: { key: string; label: string }[] = [];
   if (noHead) filters.push({ key: "head", label: "No head" });
   if (query.trim()) filters.push({ key: "q", label: `Search: ${query.trim()}` });

   function remove(key: string) {
      if (key === "head") setNoHead(false);
      if (key === "q") setQuery("");
   }

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <PageHeader title="Departments" subtitle="Every resource belongs to a department. Open one to see its people, projects and workload. One person can head more than one department.">
            {canCreate && <Link href="/admin/departments/new" className={buttonClass({ variant: "primary" })} data-testid="new-department-link">
               New department
            </Link>}
         </PageHeader>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {notice && <div role="status" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="department-tiles-summary">
            <Summary label="Departments" value={active.length} />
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
            <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="department-tiles">
                        {visible.map((department) => (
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
            </div>
            {visible.length === 0 && (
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
