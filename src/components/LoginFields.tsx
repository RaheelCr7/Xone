"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

const inputClass = "block min-h-12 w-full rounded-xl border border-slate-300 bg-surface px-3.5 py-3 text-base text-ink shadow-sm placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 aria-invalid:border-rose-500";
interface FieldProps {
  label: string;
  name: string;
  autoComplete: string;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoFocus?: boolean;
  invalid?: boolean;
  hint?: string;
}
export function TextField({ label, name, autoComplete, placeholder, required, minLength, autoFocus, invalid, hint }: FieldProps) {
  const id = useId();
  return <div>
    <label htmlFor={id} className="block text-sm font-semibold text-ink">{label}</label>
    <input id={id} name={name} type="text" autoComplete={autoComplete} placeholder={placeholder} required={required} minLength={minLength} autoFocus={autoFocus} autoCapitalize={autoComplete === "name" ? "words" : "none"} spellCheck={false} aria-invalid={invalid || undefined} aria-describedby={hint ? `${id}-hint` : undefined} className={`${inputClass} mt-2`} />
    {hint && <p id={`${id}-hint`} className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>}
  </div>;
}
export function PasswordField({ label, name, autoComplete, placeholder, required, minLength, invalid, hint }: FieldProps) {
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const id = useId();
  return <div>
    <label htmlFor={id} className="block text-sm font-semibold text-ink">{label}</label>
    <div className="relative mt-2">
      <input id={id} name={name} type={shown ? "text" : "password"} autoComplete={autoComplete} placeholder={placeholder} required={required} minLength={minLength} aria-invalid={invalid || undefined} aria-describedby={[hint ? `${id}-hint` : "", capsLock ? `${id}-caps` : ""].filter(Boolean).join(" ") || undefined} onKeyUp={event => setCapsLock(event.getModifierState("CapsLock"))} onBlur={() => setCapsLock(false)} className={`${inputClass} pr-14`} />
      <button type="button" onClick={() => setShown(value => !value)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} aria-controls={id} data-testid="toggle-password" className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
          {shown ? <><path d="M3 3l14 14" /><path d="M8.2 5.2A7.6 7.6 0 0110 5c4 0 6.7 3.2 7.5 5a8.6 8.6 0 01-2 2.8M5.6 6.6A8.8 8.8 0 002.5 10c.8 1.8 3.5 5 7.5 5 1 0 1.9-.2 2.7-.5" /></> : <><path d="M2.5 10C3.3 8.2 6 5 10 5s6.7 3.2 7.5 5c-.8 1.8-3.5 5-7.5 5S3.3 11.8 2.5 10z" /><circle cx="10" cy="10" r="2.25" /></>}
        </svg>
      </button>
    </div>
    {hint && <p id={`${id}-hint`} className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>}
    {capsLock && <p id={`${id}-caps`} role="status" className="mt-2 text-xs font-medium text-amber-700">Caps Lock is on.</p>}
  </div>;
}
export function LoginFeedback({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, [message]);
  return <div ref={ref} tabIndex={-1} role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 outline-none focus-visible:ring-2 focus-visible:ring-rose-500"><p className="font-semibold">Unable to continue</p><p className="mt-1 leading-6">{message}</p></div>;
}
export function LoginSubmitButton({ setup = false }: { setup?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} aria-busy={pending} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-70"><span aria-live="polite">{pending ? setup ? "Creating account…" : "Signing in…" : setup ? "Create Super Admin account" : "Sign in"}</span></button>;
}
