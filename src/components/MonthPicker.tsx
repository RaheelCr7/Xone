import Link from "next/link";
import { adjacentMonthKey, monthKeyLabel } from "@/lib/isoWeek";

export default function MonthPicker({ basePath, monthKey }: { basePath: string; monthKey: string }) {
  const prev = adjacentMonthKey(monthKey, -1);
  const next = adjacentMonthKey(monthKey, 1);

  return (
    <div className="flex items-center gap-3">
      <Link
        href={`${basePath}?month=${prev}`}
        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:bg-slate-50"
      >
        ← Prev
      </Link>
      <span className="min-w-32 text-center text-sm font-semibold text-[#16213e]">
        {monthKeyLabel(monthKey)}
      </span>
      <Link
        href={`${basePath}?month=${next}`}
        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:bg-slate-50"
      >
        Next →
      </Link>
    </div>
  );
}
