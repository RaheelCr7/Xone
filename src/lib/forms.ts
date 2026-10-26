import { z } from "zod";

/** The outcome of validating a submitted form: either typed data or the first problem, with the field it concerns. */
export type ParsedForm<T> = { ok: true; data: T } | { ok: false; error: string; field?: string };

/** Turns FormData into a plain object: repeated names become arrays, files stay File objects. */
export function formDataToObject(formData: FormData): Record<string, FormDataEntryValue | FormDataEntryValue[]> {
  const object: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key);
    object[key] = values.length > 1 ? values : values[0];
  }
  return object;
}

/**
 * Validates a form against a zod schema and reports the first problem in plain words. Use the `field` helpers below
 * for the usual form inputs so that "" (an untouched optional field) and "12" (a select value) are handled the same
 * way everywhere.
 */
export function parseForm<S extends z.ZodType>(schema: S, formData: FormData): ParsedForm<z.output<S>> {
  const result = schema.safeParse(formDataToObject(formData));
  if (result.success) return { ok: true, data: result.data };
  const issue = result.error.issues[0];
  const field = issue?.path.map(String).join(".") || undefined;
  return { ok: false, error: issue?.message ?? "Please check the form and try again.", field };
}

const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

/** Schema builders for the usual form inputs. */
export const field = {
  /** Required free text, trimmed. */
  text: (message: string) => z.string({ error: message }).trim().min(1, message),
  /** Optional free text: blank becomes null. */
  optionalText: () => z.preprocess(blankToUndefined, z.string().trim().optional()).transform((value) => value ?? null),
  /** A required record id from a select or hidden input. */
  id: (message: string) => z.preprocess(blankToUndefined, z.coerce.number({ error: message }).int(message).positive(message)),
  /** An optional record id: blank or missing becomes null. */
  optionalId: () => z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()).transform((value) => value ?? null),
  /** A required integer within bounds. */
  integer: (message: string, bounds: { min?: number; max?: number } = {}) => {
    let schema = z.coerce.number({ error: message }).int(message);
    if (bounds.min !== undefined) schema = schema.min(bounds.min, message);
    if (bounds.max !== undefined) schema = schema.max(bounds.max, message);
    return z.preprocess(blankToUndefined, schema);
  },
  /** Optional email: blank becomes null, anything else must look like an address. */
  optionalEmail: (message: string) => z.preprocess(blankToUndefined, z.string().trim().email(message).optional()).transform((value) => value ?? null),
  /** One of a fixed set of values. */
  oneOf: <const T extends readonly [string, ...string[]]>(values: T, message: string) => z.enum(values, { error: message }),
  /** One of a fixed set of values, falling back to a default when the input is missing or unexpected. */
  oneOfOr: <const T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
    z.preprocess((value) => (typeof value === "string" && (values as readonly string[]).includes(value) ? value : fallback), z.enum(values)),
  /** A checkbox: present ("on" or any value) means true. */
  checkbox: () => z.preprocess((value) => value !== undefined && value !== null && value !== "", z.boolean()),
  /** An ISO date string (YYYY-MM-DD) as the date inputs submit it. */
  isoDate: (message: string) => z.string({ error: message }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, message),
};
