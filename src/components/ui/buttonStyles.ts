export const BUTTON_VARIANTS = {
  primary: "brand-action bg-primary text-on-primary shadow-sm hover:bg-primary-hover",
  secondary: "bg-slate-100 text-slate-700 hover:bg-slate-200",
  outline: "border border-slate-200 bg-surface text-slate-700 hover:bg-slate-50",
  danger: "border border-rose-200 bg-surface text-rose-600 hover:bg-rose-50",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
} as const;

export const BUTTON_SIZES = {
  sm: "min-h-8 gap-1 px-2.5 text-xs",
  md: "min-h-10 gap-1.5 px-3.5 text-sm",
  lg: "min-h-11 gap-2 px-5 text-sm",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;
export type ButtonSize = keyof typeof BUTTON_SIZES;

/** Shared look for <button>, <a> and <Link> so every action reads the same. */
export function buttonClass({ variant = "primary", size = "md", className = "" }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg font-medium transition-all duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${className}`.trim();
}
