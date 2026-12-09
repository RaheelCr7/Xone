import type { ReactNode } from "react";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/buttonStyles";

/** Small presentational pieces of the admin project page, kept out of the page so it reads as data plus layout. */

export function PersonCard({ label, name, role, testId }: { label: string; name: string | null; role?: string; testId?: string }) {
   return (
      <Card className="flex items-center gap-3">
         {name ? <Avatar name={name.split(", ")[0]} size={36} /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400">&ndash;</span>}
         <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
            <p className={`break-words text-sm leading-tight font-semibold ${name ? "text-ink" : "text-slate-400"}`} data-testid={testId} title={name ?? undefined}>{name ?? "Not set"}</p>{name && role && <p className="mt-1 text-xs text-slate-500">{role}</p>}
         </div>
      </Card>
   );
}

export function InlinePicker({ label, primary = false, children }: { label: string; primary?: boolean; children: ReactNode }) {
   return (
      <details className="group inline-block text-left">
         <summary className={`${buttonClass({ variant: primary ? "primary" : "secondary", size: "sm" })} cursor-pointer list-none`}>{label}</summary>
         <div className="mt-2 rounded-2xl border border-slate-200 bg-surface p-3 shadow-[var(--shadow-card)]">{children}</div>
      </details>
   );
}

export function ActionBox({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
   return (
      <div className="rounded-xl border border-slate-200 bg-surface p-3">
         <p className="text-sm font-semibold text-ink">{title}</p>
         {hint && <p className="mb-2 text-xs text-slate-400">{hint}</p>}
         {children}
      </div>
   );
}
