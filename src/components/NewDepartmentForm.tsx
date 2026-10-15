"use client";

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { toneOf } from "@/components/UnitsBits";
import { chipClass } from "@/components/screen/chips";

type FormAction = (formData: FormData) => void | Promise<void>;

const KINDS = [
   { value: "DEVELOPMENT", label: "Development" },
   { value: "PMO", label: "PMO" },
   { value: "SHARED_FUNCTION", label: "Shared function" },
] as const;

export default function NewDepartmentForm({
   units,
   people,
   defaultUnitId,
   action,
}: {
   units: { id: number; name: string; tone: string }[];
   people: { id: number; label: string }[];
   defaultUnitId: number | null;
   action: FormAction;
}) {
   const [unitId, setUnitId] = useState<number | null>(defaultUnitId);
   const [kind, setKind] = useState<string>("");

   return (
      <form action={action} className="rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="new-department-form">
         <fieldset>
            <legend className="text-sm font-semibold text-ink">
               Unit <span className="text-rose-600" aria-hidden="true">*</span>
            </legend>
            <p className="mt-0.5 text-xs text-slate-500">Every department belongs to one unit.</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
               {units.map((unit) => {
                  const tone = toneOf(unit.tone);
                  const selected = unitId === unit.id;
                  return (
                     <label
                        key={unit.id}
                        data-testid={`unit-choice-${unit.id}`}
                        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl px-2 py-3 text-center text-sm transition focus-within:ring-2 focus-within:ring-primary/40 ${selected ? `${tone.tile} ${tone.text} font-semibold ring-2 ring-current` : "bg-surface ring-1 ring-slate-200 text-slate-700 hover:bg-slate-50"}`}
                     >
                        <input type="radio" name="unitId" value={unit.id} checked={selected} onChange={() => setUnitId(unit.id)} required className="sr-only" />
                        <span className={`h-2.5 w-2.5 rounded-full ${tone.bar}`} aria-hidden="true" />
                        {unit.name}
                     </label>
                  );
               })}
            </div>
         </fieldset>

         <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block">
               <span className="text-sm font-semibold text-ink">
                  Department name <span className="text-rose-600" aria-hidden="true">*</span>
               </span>
               <input
                  name="name"
                  required
                  maxLength={80}
                  placeholder="For example Finance"
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
               />
            </label>
            <div>
               <span className="text-sm font-semibold text-ink">Head (optional)</span>
               <SearchableSelect name="hodId" options={people.map((p) => ({ value: String(p.id), label: p.label }))} emptyOptionLabel="(no head yet)" placeholder="Search people" className="mt-1 w-full" />
            </div>
         </div>

         <div className="mt-5">
            <span className="text-sm font-semibold text-ink">Type (optional)</span>
            <input type="hidden" name="kind" value={kind} />
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Department type">
               {KINDS.map((item) => (
                  <button key={item.value} type="button" aria-pressed={kind === item.value} onClick={() => setKind(kind === item.value ? "" : item.value)} className={chipClass(kind === item.value)}>
                     {item.label}
                  </button>
               ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-400">Type only sets the tile colour and label. It doesn&apos;t change access or who needs a project.</p>
         </div>

         <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            <Button type="submit">Create department</Button>
            <Link href="/admin/departments" className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
               Cancel
            </Link>
         </div>
      </form>
   );
}
