import type { ReactNode } from "react";

/** Standard screen header: title, one line of explanation, and the screen's main actions on the right. */
export default function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
   return (
      <div className="flex flex-wrap items-end justify-between gap-3">
         <div className="min-w-0">
            <h1 className="text-3xl font-bold text-ink">{title}</h1>
            {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-500">{subtitle}</p>}
         </div>
         {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
   );
}
