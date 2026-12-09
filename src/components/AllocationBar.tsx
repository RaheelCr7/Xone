import { projectFill } from "@/lib/project/colors";
import Link from "next/link";
import type { PreviewItem } from "@/lib/allocationPreview";

/** One bar split by project; scales down past 100% so it never overflows. */
export function AllocationBar({ items, label }: { items: PreviewItem[]; label?: string }) {
   const total = items.reduce((sum, item) => sum + item.percent, 0);
   const base = Math.max(100, total);
   return (
      <div className="flex h-2.5 overflow-hidden rounded-full border border-slate-200 bg-slate-50" role="img" aria-label={label ?? `${total}% allocated`}>
         {items.map((item) => (
            <div key={item.projectId} title={`${item.name} ${item.percent}%`} className="transition-[width] duration-300" style={{ width: `${(item.percent / base) * 100}%`, background: projectFill(item.projectId) }} />
         ))}
      </div>
   );
}

export function ProjectChips({ items, hrefBase }: { items: PreviewItem[]; hrefBase?: string }) {
   if (items.length === 0) return <span className="text-xs text-slate-400">Not on any project</span>;
   return (
      <>
         {items.map((item) => (
            <span key={item.projectId} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-0.5 text-xs text-ink">
               <span className="h-2 w-2 rounded-full" style={{ background: projectFill(item.projectId) }} aria-hidden />
               {hrefBase ? <Link href={`${hrefBase}/${item.projectId}`} className="font-medium no-underline hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">{item.name} {item.percent}% →</Link> : <>{item.name} {item.percent}%</>}
            </span>
         ))}
      </>
   );
}
