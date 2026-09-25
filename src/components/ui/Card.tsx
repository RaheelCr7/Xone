import type { ReactNode } from "react";

export const CARD_TINTS = {
  white: "bg-white",
  blue: "bg-gradient-to-br from-sky-50 to-sky-100/60",
  green: "bg-gradient-to-br from-emerald-50 to-emerald-100/60",
  red: "bg-gradient-to-br from-rose-50 to-rose-100/60",
  purple: "bg-gradient-to-br from-violet-50 to-violet-100/60",
  amber: "bg-gradient-to-br from-amber-50 to-amber-100/60",
} as const;

export type CardTint = keyof typeof CARD_TINTS;

export default function Card({
  children,
  className = "",
  dark = false,
  tint = "white",
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  dark?: boolean;
  tint?: CardTint;
  /** Hover-lift + deeper shadow, for cards that are themselves a link/button to somewhere else. */
  interactive?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl p-5 shadow-[0_2px_24px_rgba(15,23,42,0.06)] transition-all duration-200 ease-out ${
        dark ? "bg-gradient-to-br from-[#1e2a4d] to-[#16213e] text-white" : CARD_TINTS[tint]
      } ${
        interactive
          ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_8px_32px_rgba(15,23,42,0.12)]"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}
