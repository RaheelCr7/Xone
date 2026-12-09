import Link from "next/link";
import type { ReactNode } from "react";
import Avatar from "@/components/ui/Avatar";
import type { UnitSummary } from "@/lib/units";

interface ToneStyle {
   tile: string;
   text: string;
   chip: string;
   bar: string;
   icon: string;
}

const UNIT_TONES: Record<string, ToneStyle> = {
   indigo: { tile: "bg-gradient-to-br from-sky-50 to-sky-100/70", text: "text-sky-700", chip: "bg-sky-500/15 text-sky-700", bar: "bg-sky-500", icon: "M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0" },
   green: { tile: "bg-gradient-to-br from-emerald-50 to-emerald-100/70", text: "text-emerald-700", chip: "bg-emerald-500/15 text-emerald-700", bar: "bg-emerald-500", icon: "M17 20h5v-2a4 4 0 00-5-3.9M9 20H4v-2a4 4 0 015-3.9m6-6.1a3 3 0 11-6 0 3 3 0 016 0z" },
   coral: { tile: "bg-gradient-to-br from-rose-50 to-rose-100/70", text: "text-rose-700", chip: "bg-rose-500/15 text-rose-700", bar: "bg-rose-500", icon: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" },
   pink: { tile: "bg-gradient-to-br from-violet-50 to-violet-100/70", text: "text-violet-700", chip: "bg-violet-500/15 text-violet-700", bar: "bg-violet-500", icon: "M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155" },
   gray: { tile: "bg-gradient-to-br from-slate-100 to-slate-200/70", text: "text-slate-700", chip: "bg-slate-500/15 text-slate-700", bar: "bg-slate-500", icon: "M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" },
   amber: { tile: "bg-gradient-to-br from-amber-50 to-amber-100/70", text: "text-amber-700", chip: "bg-amber-500/15 text-amber-700", bar: "bg-amber-500", icon: "M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" },
};

export const toneOf = (tone: string): ToneStyle => UNIT_TONES[tone] ?? UNIT_TONES.indigo;

export function UnitIcon({ tone, className = "h-5 w-5" }: { tone: string; className?: string }) {
   return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
         <path d={toneOf(tone).icon} />
      </svg>
   );
}

export function UnitTile({ unit }: { unit: UnitSummary }) {
   const style = toneOf(unit.tone);
   return (
      <Link
         href={`/admin/units/${unit.id}`}
         data-testid={`unit-tile-${unit.id}`}
         className={`group flex flex-col gap-4 rounded-2xl p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] ${style.tile}`}
      >
         <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.chip}`}>
               <UnitIcon tone={unit.tone} className="h-6 w-6" />
            </span>
            <span className="min-w-0">
               <span className={`block truncate text-base font-semibold ${style.text}`}>{unit.name}</span>
               <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                  {unit.head ? (
                     <>
                        <Avatar name={unit.head.fullName} size={18} />
                        <span className="truncate">{unit.head.fullName}</span>
                     </>
                  ) : (
                     <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">No head set</span>
                  )}
               </span>
            </span>
         </div>
         <div className="flex items-end justify-between">
            <span>
               <span className="tabular block text-3xl font-bold tracking-tight text-ink">{unit.people}</span>
               <span className="text-xs text-slate-600">people</span>
            </span>
            <span className="text-right">
               <span className="tabular block text-3xl font-bold tracking-tight text-ink">{unit.projectCount}</span>
               <span className="text-xs text-slate-600">projects</span>
            </span>
         </div>
         <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/60" role="img" aria-label={`${unit.allocatedPeople} of ${unit.people} people allocated`}>
               <div className={`animate-grow-x h-full rounded-full ${style.bar}`} style={{ width: `${unit.people === 0 ? 0 : Math.min(100, unit.allocatedPeople / unit.people * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-600"><strong className="tabular text-ink">{unit.allocatedPeople}</strong> people allocated</p>
         </div>
      </Link>
   );
}

export function Stat({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
   return (
      <div className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)]">
         <p className="text-xs font-medium text-slate-500">{label}</p>
         <p className="tabular mt-1 text-3xl font-bold tracking-tight text-ink">{value}</p>
         {children}
      </div>
   );
}
