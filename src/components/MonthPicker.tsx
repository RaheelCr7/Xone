import Link from "next/link";
import { adjacentMonthKey, monthKeyLabel } from "@/lib/isoWeek";

export default function MonthPicker({ basePath, monthKey }: { basePath: string; monthKey: string }) {
  const prev = adjacentMonthKey(monthKey, -1);
  const next = adjacentMonthKey(monthKey, 1);

  return (
    <div className="flex items-center gap-3">
      <Link
        href={`${basePath}?month=${prev}`}
        className="rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-50"
      >
        ← Prev
      </Link>
      <span className="min-w-32 text-center text-sm font-medium text-neutral-900">
        {monthKeyLabel(monthKey)}
      </span>
      <Link
        href={`${basePath}?month=${next}`}
        className="rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-50"
      >
        Next →
      </Link>
    </div>
  );
}
