import Link from "next/link";
import { chipClass } from "@/components/screen/chips";

/** Unit filter as links: server pages read ?unit=ID, and every chip keeps the other filters in the URL. */
export default function UnitChips({ units, current, hrefFor }: { units: { id: number; name: string }[]; current: number | null; hrefFor: (unitId: number | null) => string }) {
   return (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by unit" data-testid="unit-chips">
         <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unit</span>
         <Link href={hrefFor(null)} aria-current={current === null ? "true" : undefined} className={chipClass(current === null)}>All units</Link>
         {units.map((unit) => (
            <Link key={unit.id} href={hrefFor(unit.id)} aria-current={current === unit.id ? "true" : undefined} className={chipClass(current === unit.id)}>{unit.name}</Link>
         ))}
      </div>
   );
}
