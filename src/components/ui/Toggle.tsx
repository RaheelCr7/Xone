"use client";

import type { ChangeEvent, ReactNode } from "react";

export default function Toggle({
  name,
  defaultChecked,
  checked,
  onChange,
  disabled = false,
  label,
}: {
  name?: string;
  defaultChecked?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean, event: ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
  label?: ReactNode;
}) {
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => onChange?.(e.target.checked, e);
  const valueProps = checked !== undefined ? { checked } : { defaultChecked };

  return (
    <label
      className={`inline-flex items-center gap-2 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
    >
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          type="checkbox"
          name={name}
          disabled={disabled}
          onChange={handleChange}
          className="peer sr-only"
          {...valueProps}
        />
        <span className="absolute inset-0 rounded-full bg-slate-200 transition-colors duration-200 ease-out peer-checked:bg-gradient-to-r peer-checked:from-[#38bdf8] peer-checked:to-[#14b8a6]" />
        <span className="pointer-events-none absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out peer-checked:translate-x-5" />
      </span>
      {label && <span className="text-xs text-slate-500">{label}</span>}
    </label>
  );
}
