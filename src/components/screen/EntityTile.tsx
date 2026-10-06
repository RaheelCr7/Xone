import Link from "next/link";
import type { ReactNode } from "react";
import { UnitIcon, toneOf } from "@/components/UnitsBits";

/** The standard overview tile: coloured card with icon, title, a lead line, two headline numbers and a progress bar. */
export default function EntityTile({
   href,
   tone,
   title,
   subtitle,
   lead,
   left,
   right,
   percent,
   percentLabel,
   dimmed = false,
   testId,
}: {
   href: string;
   tone: string;
   title: string;
   subtitle: string;
   lead: ReactNode;
   left: { value: ReactNode; label: string };
   right: { value: ReactNode; label: string };
   percent: number;
   percentLabel: string;
   dimmed?: boolean;
   testId?: string;
}) {
   const style = toneOf(tone);
   return (
      <Link
         href={href}
         data-testid={testId}
         className={`group flex flex-col gap-3.5 rounded-2xl p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] ${style.tile} ${dimmed ? "opacity-60" : ""}`}
      >
         <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.chip}`}>
               <UnitIcon tone={tone} className="h-6 w-6" />
            </span>
            <span className="min-w-0">
               <span className={`block truncate text-base font-semibold ${style.text}`}>{title}</span>
               <span className="block truncate text-xs text-slate-600">{subtitle}</span>
            </span>
         </div>
         <div className="flex min-h-6 items-center gap-1.5 text-xs text-slate-600">{lead}</div>
         <div className="flex items-end justify-between">
            <span>
               <span className="tabular block text-3xl font-bold tracking-tight text-ink">{left.value}</span>
               <span className="text-xs text-slate-600">{left.label}</span>
            </span>
            <span className="text-right">
               <span className="tabular block text-3xl font-bold tracking-tight text-ink">{right.value}</span>
               <span className="text-xs text-slate-600">{right.label}</span>
            </span>
         </div>
         <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/60">
               <div className={`animate-grow-x h-full rounded-full ${style.bar}`} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-600"><strong className="tabular text-ink">{percentLabel}</strong></p>
         </div>
      </Link>
   );
}
