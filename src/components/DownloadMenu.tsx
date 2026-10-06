"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/ui/buttonStyles";

interface Option {
   href: string;
   testId: string;
   title: string;
   ext: string;
   detail: string;
   tone: string;
   badge?: string;
}

const OPTIONS: Option[] = [
   { href: "/resources/export?format=xlsx", testId: "export-xlsx", title: "Excel, one sheet per unit", ext: "XLSX", detail: "Summary, a sheet for each unit, and Bench", tone: "bg-emerald-100 text-emerald-700", badge: "Recommended" },
   { href: "/resources/export?format=xlsx&layout=project", testId: "export-xlsx-project", title: "Excel, sheet per project", ext: "XLSX", detail: "A Management tab, one tab per project, and a Bench tab", tone: "bg-teal-100 text-teal-700" },
   { href: "/resources/export", testId: "export-board", title: "CSV sheet", ext: "CSV", detail: "One flat list, one row per person per project", tone: "bg-sky-100 text-sky-700" },
   { href: "/resources/export?sheet=summary", testId: "export-summary", title: "People summary", ext: "CSV", detail: "One row per person with total and free allocation", tone: "bg-violet-100 text-violet-700" },
];

export default function DownloadMenu({ units = [] }: { units?: { id: number; name: string }[] }) {
   const params = useSearchParams();
   const [open, setOpen] = useState(false);
   const [chosen, setChosen] = useState<string | null>(null);
   const unit = chosen ?? params.get("unit") ?? "";
   const department = params.get("department") ?? "";
   const withScope = (href: string) => {
      if (href.includes("sheet=summary")) return href;
      const extra = new URLSearchParams();
      if (unit) extra.set("unit", unit);
      if (department) extra.set("department", department);
      return extra.size ? `${href}${href.includes("?") ? "&" : "?"}${extra}` : href;
   };
   const ref = useRef<HTMLDivElement>(null);

   useEffect(() => {
      if (!open) return;
      const onPointer = (event: MouseEvent) => {
         if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
      };
      const onKey = (event: KeyboardEvent) => {
         if (event.key === "Escape") setOpen(false);
      };
      document.addEventListener("mousedown", onPointer);
      document.addEventListener("keydown", onKey);
      return () => {
         document.removeEventListener("mousedown", onPointer);
         document.removeEventListener("keydown", onKey);
      };
   }, [open]);

   return (
      <div className="relative" ref={ref} data-testid="download-menu">
         <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={buttonClass({ variant: "primary", className: "gap-2" })} data-testid="download-button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
               <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
            </svg>
            Download
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`} aria-hidden>
               <path d="m6 9 6 6 6-6" />
            </svg>
         </button>
         {open && (
            <div role="menu" className="absolute right-0 z-30 mt-2 w-80 animate-pop-in rounded-2xl border border-slate-200 bg-surface p-2 shadow-[var(--shadow-card)]">
               <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Download resource allocation</p>
               {units.length > 0 && (
                  <label className="mx-3 mb-2 flex items-center gap-2 text-xs text-slate-500">
                     <span className="font-medium">Units</span>
                     <select value={unit} onChange={(event) => setChosen(event.target.value)} aria-label="Which units to include" data-testid="export-unit" className="flex-1 rounded-lg border border-slate-200 bg-surface px-2 py-1.5 text-sm text-slate-700">
                        <option value="">All units</option>
                        {units.map((u) => <option key={u.id} value={u.id}>{u.name} only</option>)}
                     </select>
                  </label>
               )}
               {OPTIONS.map((option) => (
                  <a key={option.testId} role="menuitem" href={withScope(option.href)} download onClick={() => setOpen(false)} data-testid={option.testId} className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
                     <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold tracking-wide ${option.tone}`}>{option.ext}</span>
                     <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm font-medium text-ink">
                           {option.title}
                           {option.badge && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">{option.badge}</span>}
                        </span>
                        <span className="block text-xs leading-snug text-slate-500">{option.detail}</span>
                     </span>
                  </a>
               ))}
            </div>
         )}
      </div>
   );
}
