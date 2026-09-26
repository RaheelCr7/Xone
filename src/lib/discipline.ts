export const DISCIPLINES = [
  { value: "BACKEND", label: "Backend" },
  { value: "FRONTEND", label: "Frontend" },
  { value: "MOBILE", label: "Mobile" },
  { value: "FULL_STACK", label: "Full Stack" },
] as const;

export type DisciplineValue = (typeof DISCIPLINES)[number]["value"];

export function parseDiscipline(raw: unknown): DisciplineValue | null {
  const value = String(raw ?? "");
  return DISCIPLINES.find((d) => d.value === value)?.value ?? null;
}

export function disciplineLabel(value: string | null | undefined): string {
  return DISCIPLINES.find((d) => d.value === value)?.label ?? "";
}
