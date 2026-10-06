"use client";

import { useState } from "react";
import type { GroupRow, Tone } from "@/lib/management360View";

export interface GroupTab {
   key: string;
   label: string;
   rows: GroupRow[];
}

const CHIP: Record<Tone, string> = {
   good: "bg-emerald-50 text-emerald-700",
   warn: "bg-amber-50 text-amber-700",
   bad: "bg-rose-50 text-rose-700",
   muted: "bg-slate-100 text-slate-500",
};

const BAR: Record<Tone, string> = {
   good: "bg-primary",
   warn: "bg-amber-500",
   bad: "bg-rose-500",
   muted: "bg-slate-300",
};

export default function Management360Groups({ tabs }: { tabs: GroupTab[] }) {
   const [active, setActive] = useState(tabs[0]?.key ?? "");
   const [openKey, setOpenKey] = useState<string | null>(null);
   const tab = tabs.find((t) => t.key === active) ?? tabs[0];
   if (!tab) return null;

   return (
      <section data-testid="m360-groups" className="mt-8">
         <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-ink">Look closer</h2>
            <div role="tablist" aria-label="Group by" className="inline-flex overflow-hidden rounded-xl border border-slate-200">
               {tabs.map((t) => (
                  <button
                     key={t.key}
                     type="button"
                     role="tab"
                     aria-selected={t.key === tab.key}
                     data-testid={`m360-tab-${t.key}`}
                     onClick={() => {
                        setActive(t.key);
                        setOpenKey(null);
                     }}
                     className={`px-4 py-2 text-sm font-medium transition ${t.key === tab.key ? "bg-primary/10 text-primary" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                     {t.label}
                  </button>
               ))}
            </div>
         </div>

         {tab.rows.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">Nothing to show here yet.</p>
         ) : (
            <div className="mt-3 space-y-2">
               {tab.rows.map((row) => {
                  const open = openKey === row.key;
                  return (
                     <div key={row.key} data-testid="m360-group" className="overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)]">
                        <button
                           type="button"
                           aria-expanded={open}
                           onClick={() => setOpenKey(open ? null : row.key)}
                           className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                        >
                           <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-ink">{row.name}</span>
                              <span className="text-sm text-slate-500">{row.resources === 1 ? "1 resource" : `${row.resources} resources`}</span>
                           </span>
                           <span className="hidden w-28 flex-none sm:block">
                              <span className="text-xs text-slate-500">{row.workloadWord}</span>
                              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-100">
                                 <span className={`block h-full rounded-full ${BAR[row.workloadTone]}`} style={{ width: `${Math.min(row.workloadPercent ?? 0, 100)}%` }} />
                              </span>
                           </span>
                           <span className={`flex-none whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-medium ${CHIP[row.scoreChip.tone]}`}>{row.scoreChip.text}</span>
                           <span aria-hidden className="flex-none text-xs text-slate-400">{open ? "▾" : "▸"}</span>
                        </button>
                        {open && (
                           <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 px-4 py-3 sm:grid-cols-4">
                              <Fact label="Resources" value={String(row.resources)} />
                              <Fact label="Workload" value={row.workloadPercent === null ? "Not available" : `${row.workloadPercent}%`} />
                              <Fact label="Average score" value={row.avgScoreText} />
                              <Fact label="Heads up" value={row.headsUp} small />
                           </dl>
                        )}
                     </div>
                  );
               })}
            </div>
         )}
      </section>
   );
}

function Fact({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
   return (
      <div>
         <dt className="text-xs text-slate-500">{label}</dt>
         <dd className={`mt-0.5 font-medium text-ink ${small ? "text-sm" : "text-base"}`}>{value}</dd>
      </div>
   );
}
