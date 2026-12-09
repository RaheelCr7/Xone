import Link from "next/link";
import type { ReactNode } from "react";
import Card from "@/components/ui/Card";

type Tone = "indigo" | "green" | "amber" | "rose" | "violet";

const TONE_ICON: Record<Tone, string> = {
   indigo: "bg-sky-100 text-sky-700",
   green: "bg-emerald-100 text-emerald-700",
   amber: "bg-amber-100 text-amber-800",
   rose: "bg-rose-500/15 text-rose-700",
   violet: "bg-violet-500/15 text-violet-700",
};

const TONE_BAR: Record<Tone, string> = {
   indigo: "bg-sky-500",
   green: "bg-emerald-500",
   amber: "bg-amber-500",
   rose: "bg-rose-500",
   violet: "bg-violet-500",
};

const ICON_PATHS = {
   briefcase: "M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0",
   calendar: "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5",
   chart: "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z",
   bell: "M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0",
   check: "M4.5 12.75l6 6 9-13.5",
   arrow: "M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3",
} as const;

export type HomeIcon = keyof typeof ICON_PATHS;

function Icon({ name, className = "h-5 w-5" }: { name: HomeIcon; className?: string }) {
   return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
         <path d={ICON_PATHS[name]} />
      </svg>
   );
}

export function Hero({ name, dateLabel, summary, actions }: { name: string; dateLabel: string; summary: string; actions: { href: string; label: string; icon?: HomeIcon }[] }) {
   return (
      <header className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 xl:flex-row xl:items-center" data-testid="home-header">
         <div>
         <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">My workspace <span className="mx-2 text-slate-300">/</span> {dateLabel}</p>
         <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Welcome, {name}</h1>
         <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">{summary}</p>
         </div>
         <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
            {actions.map((action, index) => (
               <Link
                  key={action.href}
                  href={action.href}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium no-underline shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                     index === 0 ? "brand-action bg-primary text-white hover:opacity-90" : "border border-slate-200 bg-surface text-slate-700 hover:border-primary/30 hover:bg-primary-soft"
                  }`}
               >
                  <Icon name={action.icon ?? "briefcase"} className="h-4 w-4 shrink-0" />
                  {action.label}
               </Link>
            ))}
         </nav>
      </header>
   );
}

export function KpiTile({
   href,
   label,
   value,
   caption,
   icon,
   tone,
   ring,
   testId,
}: {
   href: string;
   label: string;
   value: ReactNode;
   caption: string;
   icon: HomeIcon;
   tone: Tone;
   /** 0-100: draws a progress ring around the icon. */
   ring?: number | null;
   testId?: string;
}) {
   const circumference = 2 * Math.PI * 20;
   return (
      <Link href={href} className="group block rounded-2xl focus-visible:outline-offset-4" data-testid={testId}>
         <Card interactive className="h-full border border-slate-200/80 p-5! shadow-none!">
            <div className="flex items-start justify-between gap-3">
               <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-500">{label}</p>
                  <p className="tabular mt-1.5 break-words text-2xl font-semibold tracking-tight text-ink">{value}</p>
               </div>
               <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                  {typeof ring === "number" && (
                     <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
                        <circle cx="24" cy="24" r="20" fill="none" strokeWidth="4" className="stroke-slate-200" />
                        <circle
                           cx="24"
                           cy="24"
                           r="20"
                           fill="none"
                           strokeWidth="4"
                           strokeLinecap="round"
                           className="stroke-sky-500 transition-all duration-700"
                           strokeDasharray={`${(Math.max(0, Math.min(100, ring)) / 100) * circumference} ${circumference}`}
                        />
                     </svg>
                  )}
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition group-hover:scale-110 ${TONE_ICON[tone]}`}>
                     <Icon name={icon} className="h-5 w-5" />
                  </span>
               </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">{caption}</p>
         </Card>
      </Link>
   );
}

export function SectionCard({ title, icon, href, linkLabel, className = "", testId, children }: { title: string; icon: HomeIcon; href?: string; linkLabel?: string; className?: string; testId?: string; children: ReactNode }) {
   return (
      <Card className={`border border-slate-200/80 shadow-none! ${className}`}>
         <div data-testid={testId}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
               <h2 className="flex items-center gap-2.5 text-base font-semibold text-ink">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${icon === "calendar" ? TONE_ICON.green : icon === "bell" ? TONE_ICON.amber : TONE_ICON.indigo}`}>
                     <Icon name={icon} className="h-4.5 w-4.5" />
                  </span>
                  {title}
               </h2>
               {href && linkLabel && (
                  <Link href={href} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 no-underline transition hover:border-primary/30 hover:bg-primary-soft hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                     <Icon name={icon} className="h-3.5 w-3.5" />
                     {linkLabel}
                  </Link>
               )}
            </div>
            {children}
         </div>
      </Card>
   );
}

export function MiniBar({ percent, tone = "indigo" }: { percent: number; tone?: Tone }) {
   return (
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${percent}% allocated`}>
         <div className={`animate-grow-x h-full rounded-full ${TONE_BAR[tone]}`} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
      </div>
   );
}
