"use client";

import { useState, type ReactNode } from "react";

export interface InfoTab {
   key: string;
   label: string;
   count?: number;
   content: ReactNode;
}

export default function InfoTabs({ tabs }: { tabs: InfoTab[] }) {
   const [active, setActive] = useState(tabs[0]?.key);
   const current = tabs.find((tab) => tab.key === active) ?? tabs[0];
   if (!current) return null;

   return (
      <div className="mt-6" data-testid="info-tabs">
         <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1" role="tablist">
            {tabs.map((tab) => (
               <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={current.key === tab.key}
                  onClick={() => setActive(tab.key)}
                  className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-primary ${current.key === tab.key ? "bg-surface font-semibold text-primary shadow-sm" : "text-slate-500 hover:bg-surface/60 hover:text-ink"}`}
               >
                  {tab.label}
                  {tab.count ? <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{tab.count}</span> : null}
               </button>
            ))}
         </div>
         <div className="mt-3 rounded-xl border border-slate-200 bg-surface px-4 py-4" role="tabpanel">{current.content}</div>
      </div>
   );
}
