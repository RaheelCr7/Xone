"use client";

import { useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";

type FormAction = (formData: FormData) => void | Promise<void>;
type Kind = "DEVELOPMENT" | "PMO" | "SHARED_FUNCTION";

export default function DepartmentSettings({
   departmentId,
   hodId,
   kind: initialKind,
   active: initialActive,
   unitId: initialUnit,
   candidates,
   units,
   action,
}: {
   departmentId: number;
   hodId: number | null;
   kind: Kind | null;
   active: boolean;
   unitId: number | null;
   candidates: { id: number; fullName: string }[];
   units: { id: number; name: string }[];
   action: FormAction;
}) {
   const start = { hod: hodId === null ? "" : String(hodId), kind: (initialKind ?? "") as Kind | "", active: initialActive, unit: initialUnit === null ? "" : String(initialUnit) };
   const [hod, setHod] = useState(start.hod);
   const [kind, setKind] = useState<Kind | "">(start.kind);
   const [active, setActive] = useState(start.active);
   const [unit, setUnit] = useState(start.unit);
   const dirty = hod !== start.hod || kind !== start.kind || active !== start.active || unit !== start.unit;
   const options = useMemo(() => candidates.map((c) => ({ value: String(c.id), label: c.fullName })), [candidates]);
   const kinds: { value: Kind | ""; label: string }[] = [
      { value: "DEVELOPMENT", label: "Development" },
      { value: "PMO", label: "PMO" },
      { value: "SHARED_FUNCTION", label: "Shared" },
      { value: "", label: "None" },
   ];

   return (
      <form action={action} className="space-y-5">
         <input type="hidden" name="departmentId" value={departmentId} />
         <input type="hidden" name="returnTo" value={`/admin/departments/${departmentId}`} />
         <input type="hidden" name="hodId" value={hod} />
         <input type="hidden" name="kind" value={kind} />
         <input type="hidden" name="unitId" value={unit} />
         {active && <input type="hidden" name="active" value="on" />}

         <div>
            <span className="text-xs font-medium text-slate-600">Head of department</span>
            <div className="mt-1.5"><SearchableSelect value={hod} onChange={setHod} options={options} placeholder="Search people" emptyOptionLabel="Not set" /></div>
         </div>

         <div>
            <label className="text-xs font-medium text-slate-600" htmlFor="department-unit">Unit</label>
            <select id="department-unit" value={unit} onChange={(event) => setUnit(event.target.value)} className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm">
               <option value="">No unit</option>
               {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
         </div>

         <div>
            <span className="text-xs font-medium text-slate-600">Kind</span>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Kind">
               {kinds.map((item) => (
                  <button key={item.label} type="button" role="radio" aria-checked={kind === item.value} onClick={() => setKind(item.value)} className={`rounded-lg px-2 py-2 text-xs font-medium transition ${kind === item.value ? "bg-primary-soft text-primary ring-1 ring-primary/40" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                     {item.label}
                  </button>
               ))}
            </div>
         </div>

         <div className="flex items-center justify-between gap-3">
            <span>
               <span className="block text-sm font-medium text-ink">Active</span>
               <span className="block text-xs text-slate-500">Inactive departments are dimmed and skipped in readiness checks.</span>
            </span>
            <button type="button" role="switch" aria-checked={active} onClick={() => setActive((v) => !v)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${active ? "bg-primary" : "bg-slate-300"}`}>
               <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${active ? "translate-x-5" : ""}`} />
            </button>
         </div>

         <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
            <Button type="submit" disabled={!dirty}>Save changes</Button>
            <Button type="button" variant="outline" disabled={!dirty} onClick={() => { setHod(start.hod); setKind(start.kind); setActive(start.active); setUnit(start.unit); }}>Reset</Button>
            {dirty && <span role="status" className="text-xs text-slate-500">Unsaved changes</span>}
         </div>
      </form>
   );
}
