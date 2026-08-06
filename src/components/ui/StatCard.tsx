import type { ReactNode } from "react";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

export default function StatCard({
  label,
  value,
  delta,
  deltaVariant = "success",
  caption,
  dark = false,
  icon,
}: {
  label: string;
  value: ReactNode;
  delta?: string;
  deltaVariant?: "success" | "danger" | "warning" | "neutral";
  caption?: string;
  dark?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Card dark={dark}>
      <div className="flex items-center justify-between">
        <p className={`text-sm font-medium ${dark ? "text-white/80" : "text-slate-500"}`}>{label}</p>
        {icon}
      </div>
      <p className={`mt-2 text-2xl font-bold ${dark ? "text-white" : "text-slate-900"}`}>{value}</p>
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
