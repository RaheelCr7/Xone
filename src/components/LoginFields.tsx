"use client";

import { useState } from "react";

const inputClass =
  "block w-full rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-sm text-ink shadow-sm placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

interface FieldProps {
  label: string;
  name: string;
  autoComplete: string;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoFocus?: boolean;
}

export function TextField({ label, name, autoComplete, placeholder, required, minLength, autoFocus }: FieldProps) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <input
        name={name}
        type="text"
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
        autoFocus={autoFocus}
        autoCapitalize="none"
        spellCheck={false}
        className={`${inputClass} mt-1`}
      />
    </label>
  );
}

export function PasswordField({ label, name, autoComplete, placeholder, required, minLength }: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <span className="relative mt-1 block">
        <input
          name={name}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required={required}
          minLength={minLength}
          className={`${inputClass} pr-11`}
        />
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          data-testid="toggle-password"
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
            {shown ? (
              <>
                <path d="M3 3l14 14" />
                <path d="M8.2 5.2A7.6 7.6 0 0110 5c4 0 6.7 3.2 7.5 5a8.6 8.6 0 01-2 2.8M5.6 6.6A8.8 8.8 0 002.5 10c.8 1.8 3.5 5 7.5 5 1 0 1.9-.2 2.7-.5" />
              </>
            ) : (
              <>
                <path d="M2.5 10C3.3 8.2 6 5 10 5s6.7 3.2 7.5 5c-.8 1.8-3.5 5-7.5 5S3.3 11.8 2.5 10z" />
                <circle cx="10" cy="10" r="2.25" />
              </>
            )}
          </svg>
        </button>
      </span>
    </label>
  );
}
