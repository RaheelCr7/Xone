"use client";

import { useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import SearchableSelect from "@/components/ui/SearchableSelect";

type FormAction = (formData: FormData) => void | Promise<void>;

export default function UnitHeadPicker({ unitId, headUserId, candidates, action }: { unitId: number; headUserId: number | null; candidates: { id: number; fullName: string }[]; action: FormAction }) {
   const initial = headUserId === null ? "" : String(headUserId);
   const [value, setValue] = useState(initial);
   const options = useMemo(() => candidates.map((c) => ({ value: String(c.id), label: c.fullName })), [candidates]);

   return (
      <form action={action} className="flex flex-wrap items-end gap-2">
         <input type="hidden" name="unitId" value={unitId} />
         <input type="hidden" name="headUserId" value={value} />
         <div className="min-w-[220px] flex-1">
            <span className="text-xs font-medium text-slate-600">Head of unit</span>
            <div className="mt-1.5">
               <SearchableSelect value={value} onChange={setValue} options={options} placeholder="Search people" emptyOptionLabel="Not set" />
            </div>
         </div>
         <Button type="submit" disabled={value === initial}>Save head</Button>
      </form>
   );
}
