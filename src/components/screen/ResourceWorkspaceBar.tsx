"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ActiveFilters from "@/components/screen/ActiveFilters";
import { chipClass } from "@/components/screen/chips";

interface Tab {
   key: string;
   label: string;
   href: string;
   filters: boolean;
   departments: boolean;
}

/** The shared Resources filter: one Unit/Department filter that follows you between the people screens. The screens themselves live in the menu. */
export default function ResourceWorkspaceBar({ tabs, active, units, departments }: { tabs: Tab[]; active: string; units: { id: number; name: string }[]; departments: { id: number; name: string; unitId: number | null }[] }) {
   const router = useRouter();
   const pathname = usePathname();
   const params = useSearchParams();
   const unit = params.get("unit") ?? "";
   const department = params.get("department") ?? "";
   const current = tabs.find((t) => t.key === active);

   function setParam(key: string, value: string, drop: string[] = []) {
      const next = new URLSearchParams(params.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      for (const k of drop) next.delete(k);
      router.push(next.size ? `${pathname}?${next}` : pathname);
   }

   const unitName = units.find((u) => String(u.id) === unit)?.name;
   const departmentName = departments.find((d) => String(d.id) === department)?.name;
   const filters: { key: string; label: string }[] = [];
   if (unit) filters.push({ key: "unit", label: `Unit: ${unitName ?? unit}` });
   if (department && current?.departments) filters.push({ key: "department", label: `Department: ${departmentName ?? department}` });

   if (!current?.filters) return null;

   return (
      <div className="mb-5" data-testid="resource-workspace">
         <div className="space-y-2 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]" data-testid="resource-filters">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by unit">
               <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unit</span>
               <button type="button" aria-pressed={unit === ""} onClick={() => setParam("unit", "", ["department"])} className={chipClass(unit === "")}>All units</button>
               {units.map((u) => (
                  <button
                     key={u.id}
                     type="button"
                     aria-pressed={unit === String(u.id)}
                     onClick={() => {
                        const dept = departments.find((d) => String(d.id) === department);
                        setParam("unit", String(u.id), dept && dept.unitId !== u.id ? ["department"] : []);
                     }}
                     className={chipClass(unit === String(u.id))}
                  >
                     {u.name}
                  </button>
               ))}
            </div>
            {current.departments && (
            <div className="flex flex-wrap items-center gap-2">
               <label className="inline-flex items-center gap-2 text-xs text-slate-500">
                  <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Dept.</span>
                  <select
                     value={department}
                     aria-label="Department"
                     onChange={(event) => setParam("department", event.target.value)}
                     className="rounded-xl border border-slate-200 bg-surface px-3 py-1.5 text-sm text-slate-700"
                  >
                     <option value="">{unit ? "All departments in unit" : "All departments"}</option>
                     {departments.filter((d) => !unit || String(d.unitId) === unit).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
               </label>
            </div>
            )}
            <ActiveFilters
               filters={filters}
               onRemove={(key) => setParam(key, "", key === "unit" ? ["department"] : [])}
               onClearAll={() => {
                  const next = new URLSearchParams(params.toString());
                  next.delete("unit");
                  next.delete("department");
                  router.push(next.size ? `${pathname}?${next}` : pathname);
               }}
            />
         </div>
      </div>
   );
}
