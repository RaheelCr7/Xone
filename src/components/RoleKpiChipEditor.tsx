"use client";

import { useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";

interface KpiRow {
  id: number;
  text: string;
  weight: number;
}

export default function RoleKpiChipEditor({
  roleId,
  kpis,
  batchUpdateKpisAction,
  deleteKpiAction,
}: {
  roleId: number;
  kpis: KpiRow[];
  batchUpdateKpisAction: (formData: FormData) => void;
  deleteKpiAction: (formData: FormData) => void;
}) {
  const [rows, setRows] = useState<KpiRow[]>(kpis.map((k) => ({ ...k })));
  const [, startTransition] = useTransition();

  const total = rows.reduce((sum, r) => sum + r.weight, 0);
  const remaining = Math.round((100 - total) * 10) / 10;

  function adjust(id: number, delta: number) {
    setRows((prev) => {
      const row = prev.find((r) => r.id === id);
      if (!row) return prev;
      const nextValue = row.weight + delta;
      if (delta > 0 && remaining <= 0) return prev;
      if (nextValue < 0) return prev;
      return prev.map((r) => (r.id === id ? { ...r, weight: nextValue } : r));
    });
  }

  function setText(id: number, text: string) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, text } : r)));
  }

  function remove(id: number) {
    if (!window.confirm("Remove this KPI? This can't be undone.")) return;
    const formData = new FormData();
    formData.set("kpiId", String(id));
    startTransition(() => {
      deleteKpiAction(formData);
    });
  }

  return (
    <form action={batchUpdateKpisAction}>
      <input type="hidden" name="roleId" value={roleId} />
      <input type="hidden" name="payload" value={JSON.stringify(rows)} />

      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2">
            <span className="w-5 shrink-0 text-xs text-slate-400">{index + 1}.</span>
            <input
              value={row.text}
              onChange={(e) => setText(row.id, e.target.value)}
              className="min-w-[10rem] flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm"
            />
            <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-1">
              <button
                type="button"
                onClick={() => adjust(row.id, -1)}
                disabled={row.weight <= 0}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-sm font-medium text-slate-500 shadow-sm disabled:opacity-30"
              >
                −
              </button>
              <span className="w-12 text-center text-sm font-semibold text-ink">
                {Math.round(row.weight * 10) / 10}%
              </span>
              <button
                type="button"
                onClick={() => adjust(row.id, 1)}
                disabled={remaining <= 0}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-sm font-medium text-slate-500 shadow-sm disabled:opacity-30"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={() => remove(row.id)}
              className="shrink-0 text-xs font-medium text-rose-600 hover:text-rose-800"
            >
              Remove
            </button>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-400">No KPIs yet.</p>}
      </div>

      {rows.length > 0 && (
        <div className="mt-3 flex items-center justify-between">
          <Badge variant={remaining === 0 ? "success" : remaining > 0 ? "warning" : "danger"}>
            {remaining === 0
              ? "Fully allocated — 100%"
              : remaining > 0
                ? `${remaining}% unallocated`
                : `${Math.abs(remaining)}% over 100%`}
          </Badge>
          <Button type="submit" variant="outline" className="text-xs">
            Save all
          </Button>
        </div>
      )}
    </form>
  );
}
