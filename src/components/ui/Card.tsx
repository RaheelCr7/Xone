import type { ReactNode } from "react";

export default function Card({
  children,
  className = "",
  dark = false,
}: {
  children: ReactNode;
  className?: string;
  dark?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl p-5 shadow-[0_2px_24px_rgba(15,23,42,0.06)] ${
        dark ? "bg-gradient-to-br from-[#1e2a4d] to-[#16213e] text-white" : "bg-white"
      } ${className}`}
    >
      {children}
    </div>
  );
}
