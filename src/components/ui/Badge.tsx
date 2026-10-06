import type { ReactNode } from "react";

const VARIANTS = {
  success: "bg-emerald-100 text-emerald-700 ring-1 ring-inset ring-emerald-500/20",
  danger: "bg-rose-100 text-rose-700 ring-1 ring-inset ring-rose-500/20",
  warning: "bg-amber-100 text-amber-700 ring-1 ring-inset ring-amber-500/25",
  neutral: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/50",
  "on-dark": "bg-white/15 text-white",
} as const;

export default function Badge({
  children,
  variant = "neutral",
  className = "",
}: {
  children: ReactNode;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
