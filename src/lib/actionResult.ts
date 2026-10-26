import { isDomainError } from "@/lib/errors";

/**
 * What a server action returns to a form that renders the outcome in place (through `useActionState`) instead of
 * redirecting with `?error=`. New and reworked actions use this; redirecting actions keep working as they are.
 */
export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string; field?: string };

export function succeed<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function failure(error: string, field?: string): ActionResult<never> {
  return field ? { ok: false, error, field } : { ok: false, error };
}

/** Turns a DomainError into a failure the form can show; anything else is a bug and is rethrown. */
export function failureFromError(error: unknown): ActionResult<never> {
  if (isDomainError(error)) return failure(error.message);
  throw error;
}
