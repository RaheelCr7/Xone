import type { ReactNode } from "react";
import Card, { type CardTint } from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const TINT_ACCENT: Record<CardTint, string> = {
  white: "text-slate-900",
  blue: "text-sky-700",
  green: "text-emerald-700",
  red: "text-rose-700",
  purple: "text-violet-700",
  amber: "text-amber-700",
};

const TINT_ICON_BG: Record<CardTint, string> = {
  white: "bg-slate-100 text-slate-500",
  blue: "bg-sky-500/15 text-sky-700",
  green: "bg-emerald-500/15 text-emerald-700",
  red: "bg-rose-500/15 text-rose-700",
  purple: "bg-violet-500/15 text-violet-700",
  amber: "bg-amber-500/15 text-amber-700",
};

export default function StatCard({
  label,
  value,
  delta,
  deltaVariant = "success",
  caption,
  dark = false,
  tint = "white",
  icon,
}: {
  label: string;
  value: ReactNode;
  delta?: string;
  deltaVariant?: "success" | "danger" | "warning" | "neutral";
  caption?: string;
  dark?: boolean;
  tint?: CardTint;
  icon?: ReactNode;
}) {
  return (
    <Card dark={dark} tint={tint}>
      <div className="flex items-center justify-between">
        <p className={`text-sm font-medium ${dark ? "text-white/80" : "text-slate-500"}`}>{label}</p>
        {icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              dark ? "bg-white/15 text-white" : TINT_ICON_BG[tint]
            }`}
          >
            {icon}
          </span>
        )}
      </div>
      <p
        className={`tabular mt-2 text-3xl font-bold tracking-tight ${dark ? "text-white" : TINT_ACCENT[tint]}`}
      >
        {value}
      </p>
      {(delta || caption) && (
        <div className="mt-2 flex items-center gap-2">
          {delta && <Badge variant={dark ? "on-dark" : deltaVariant}>{delta}</Badge>}
          {caption && (
            <span className={`text-xs ${dark ? "text-white/70" : "text-slate-400"}`}>{caption}</span>
          )}
        </div>
      )}
    </Card>
  );
}
