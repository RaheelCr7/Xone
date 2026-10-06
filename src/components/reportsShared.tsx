"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { toCsv } from "@/lib/csv";

export function Tile({ label, value, hint, active, onClick }: { label: string; value: string | number; hint: string; active?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="block text-xs text-slate-500">{label}</span>
      <span className="text-2xl font-semibold text-ink">{value}</span>
      <span className="ml-1.5 text-xs text-slate-500">{hint}</span>
    </>
  );
  const base = "rounded-2xl border px-3 py-2.5 text-left";
  if (!onClick) return <div className={`${base} border-transparent bg-slate-50`}>{body}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`${base} transition-colors ${active ? "border-primary bg-primary/10" : "border-transparent bg-slate-50 hover:border-slate-200"}`}>
      {body}
    </button>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-transparent bg-primary/10 font-medium text-primary" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {children}
    </button>
  );
}

export function rowKeys(action: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      action();
    }
  };
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const blob = new Blob([toCsv(headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report";
}

