"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** A dropdown filter that lives in the URL, so server pages can read it and links keep working. */
export default function UrlFilterSelect({ paramKey, options, allLabel, label }: { paramKey: string; options: { value: string; label: string }[]; allLabel: string; label: string }) {
   const router = useRouter();
   const pathname = usePathname();
   const params = useSearchParams();
   const current = params.get(paramKey) ?? "";

   return (
      <label className="inline-flex items-center gap-2 text-xs text-slate-500">
         <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
         <select
            value={current}
            aria-label={label}
            onChange={(event) => {
               const next = new URLSearchParams(params.toString());
               if (event.target.value) next.set(paramKey, event.target.value);
               else next.delete(paramKey);
               router.push(next.size ? `${pathname}?${next}` : pathname);
            }}
            className="rounded-xl border border-slate-200 bg-surface px-3 py-1.5 text-sm text-slate-700"
         >
            <option value="">{allLabel}</option>
            {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
         </select>
      </label>
   );
}
