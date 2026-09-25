interface RankedBarListItem {
  name: string;
  value: number;
  caption?: string;
}

export default function RankedBarList({
  items,
  max = 100,
  colorFrom = "#38bdf8",
  colorTo = "#14b8a6",
  valueSuffix = "%",
  emptyLabel = "Not enough data yet.",
}: {
  items: RankedBarListItem[];
  max?: number;
  colorFrom?: string;
  colorTo?: string;
  valueSuffix?: string;
  emptyLabel?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center text-sm text-slate-400">{emptyLabel}</div>
    );
  }

  return (
    <div className="space-y-3.5">
      {items.map((item, index) => {
        const pct = Math.max(3, Math.min(100, (item.value / max) * 100));
        return (
          <div key={`${item.name}-${index}`}>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate font-medium text-slate-600">
                <span className="mr-1.5 text-slate-300">{index + 1}.</span>
                {item.name}
              </span>
              <span className="shrink-0 font-semibold text-[#16213e]">
                {Math.round(item.value)}
                {valueSuffix}
                {item.caption ? <span className="ml-1 font-normal text-slate-400">{item.caption}</span> : null}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${colorFrom}, ${colorTo})` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
