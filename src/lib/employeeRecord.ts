/** Pure helpers for the HR record fields on a user: employee number, employment type, and grade. */

export const EMPLOYMENT_TYPES = [
  { value: "PERMANENT", label: "Permanent" },
  { value: "PROBATION", label: "Probation" },
  { value: "CONTRACT", label: "Contract" },
  { value: "INTERN", label: "Intern" },
] as const;

export type EmploymentTypeValue = (typeof EMPLOYMENT_TYPES)[number]["value"];

export function employmentTypeLabel(value: string | null | undefined): string | null {
  return EMPLOYMENT_TYPES.find((type) => type.value === value)?.label ?? null;
}

/** "Permanent ", "probation" -> PERMANENT / PROBATION. Anything else (including blank) -> null. */
export function parseEmploymentType(raw: unknown): EmploymentTypeValue | null {
  const key = String(raw ?? "").trim().toUpperCase();
  return EMPLOYMENT_TYPES.find((type) => type.value === key)?.value ?? null;
}

/** Trims, upper-cases, and drops inner spaces: " a1012 " -> "A1012". Blank -> null. */
export function normalizeEmployeeNo(raw: unknown): string | null {
  const value = String(raw ?? "").replace(/\s+/g, "").toUpperCase();
  return value || null;
}

/** "l5" / " L5 " -> "L5". Blank and "-" mean "no grade" and give null. Anything else is returned upper-cased for validation. */
export function normalizeGrade(raw: unknown): string | null {
  const value = String(raw ?? "").trim().toUpperCase();
  return value === "" || value === "-" ? null : value;
}

/** Grades run L1 to L20. null (no grade) is valid. */
export function isValidGrade(value: string | null): boolean {
  if (value === null) return true;
  const match = /^L(\d{1,2})$/.exec(value);
  if (!match) return false;
  const level = Number(match[1]);
  return level >= 1 && level <= 20;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2019-02-11" -> that calendar day at UTC midnight. Anything that is not a real calendar date -> null. */
export function parseJoiningDate(raw: unknown): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw ?? "").trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && year >= 1950 ? date : null;
}

/** Date-only values are stored at UTC midnight, so always read them back in UTC: 2019-02-11 -> "11 Feb 2019". */
export function formatJoiningDate(date: Date | null | undefined): string | null {
  if (!date) return null;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "2019-02-11" for <input type="date">. */
export function joiningDateInputValue(date: Date | null | undefined): string {
  return date ? date.toISOString().slice(0, 10) : "";
}
