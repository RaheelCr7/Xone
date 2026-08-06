import type { ImprovementArea } from "@/lib/dashboard";

export default function ImprovementAreas({ areas }: { areas: ImprovementArea[] }) {
  if (areas.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No recurring gaps in your approved scores — keep it up.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {areas.map((area) => (
        <li key={area.kpiText}>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-700">{area.kpiText}</span>
            <span className="text-slate-400">{area.needsImprovementPercent}% not fully met</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-500"
              style={{ width: `${area.needsImprovementPercent}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
