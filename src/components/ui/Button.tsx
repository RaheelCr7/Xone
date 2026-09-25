"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

const VARIANTS = {
  primary:
    "bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] text-white hover:opacity-90 shadow-[0_4px_14px_rgba(20,184,166,0.35)]",
  secondary: "bg-slate-100 text-slate-700 hover:bg-slate-200",
  outline: "border border-slate-200 text-slate-600 hover:bg-slate-50",
  danger: "border border-rose-200 text-rose-600 hover:bg-rose-50",
  ghost: "text-slate-500 hover:text-slate-800",
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  children: ReactNode;
}

export default function Button({ variant = "primary", className = "", children, ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-all duration-150 ease-out active:scale-95 disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
