import { DAY_MS } from "@/lib/dates";
// Pure helpers for the Bench screen (no server-only imports so the client view and tests share them).
import type { ResourceGroup } from "@/lib/resourceGroups";

export const LONG_WAIT_DAYS = 14;

export interface BenchPerson {
   id: number;
   name: string;
   group: ResourceGroup;
   /** Level (role name) or job title, already chosen on the server by what the viewer may see. */
   staffRole: string | null;
   department: string | null;
   manager: string | null;
   lastProject: string | null;
   /** Calendar day (YYYY-MM-DD) the person became free, or null when never assigned. */
   benchSince: string | null;
   /** Null when the viewer has no KPI data for this person. */
   kpi: "ON_TRACK" | "CAUTION" | "REVIEW_TRIGGERED" | "NO_DATA" | null;
}

export type BenchSort = "since" | "name" | "kpi";

export const BENCH_SORTS: { key: BenchSort; label: string }[] = [
   { key: "since", label: "Longest on bench first" },
   { key: "name", label: "Name A to Z" },
   { key: "kpi", label: "KPI warnings first" },
];

export function parseBenchSort(value: string | null | undefined): BenchSort {
   return BENCH_SORTS.some((s) => s.key === value) ? (value as BenchSort) : "since";
}

const dayNumber = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / DAY_MS);

/** Whole days on the bench as of today, or null when unknown. Never negative. */
export function daysOnBench(benchSince: string | null, todayIso: string): number | null {
   if (!benchSince) return null;
   return Math.max(0, dayNumber(todayIso) - dayNumber(benchSince));
}

export function hasKpiWarning(person: Pick<BenchPerson, "kpi">): boolean {
   return person.kpi === "CAUTION" || person.kpi === "REVIEW_TRIGGERED";
}

export function benchWaitText(days: number | null): string {
   if (days === null) return "No project yet";
   if (days === 0) return "Free today";
   return days === 1 ? "1 day on bench" : `${days} days on bench`;
}

function matchesQuery(person: BenchPerson, query: string): boolean {
   const q = query.trim().toLowerCase();
   if (!q) return true;
   return [person.name, person.staffRole, person.department, person.manager, person.lastProject].some((v) => (v ?? "").toLowerCase().includes(q));
}

export function filterBench(people: BenchPerson[], opts: { group: ResourceGroup; department: string | null; query: string }): BenchPerson[] {
   return people.filter((p) => p.group === opts.group && (!opts.department || p.department === opts.department) && matchesQuery(p, opts.query));
}

/** Unknown wait (never assigned) counts as the longest, since nothing has ever kept them busy. */
const waitKey = (p: BenchPerson, todayIso: string) => daysOnBench(p.benchSince, todayIso) ?? Number.MAX_SAFE_INTEGER;

export function sortBench(people: BenchPerson[], sort: BenchSort, todayIso: string): BenchPerson[] {
   const bySince = (a: BenchPerson, b: BenchPerson) => waitKey(b, todayIso) - waitKey(a, todayIso) || a.name.localeCompare(b.name);
   const copy = [...people];
   if (sort === "name") return copy.sort((a, b) => a.name.localeCompare(b.name));
   if (sort === "kpi") return copy.sort((a, b) => Number(hasKpiWarning(b)) - Number(hasKpiWarning(a)) || bySince(a, b));
   return copy.sort(bySince);
}

export function departmentsOf(people: BenchPerson[]): string[] {
   return [...new Set(people.map((p) => p.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b));
}

export interface BenchSummary {
   total: number;
   longest: { name: string; days: number } | null;
   warnings: number;
   longWaits: number;
}

export function summarise(people: BenchPerson[], todayIso: string): BenchSummary {
   let longest: BenchSummary["longest"] = null;
   let longWaits = 0;
   for (const p of people) {
      const days = daysOnBench(p.benchSince, todayIso);
      if (days === null) continue;
      if (days > LONG_WAIT_DAYS) longWaits += 1;
      if (!longest || days > longest.days) longest = { name: p.name, days };
   }
   return { total: people.length, longest, warnings: people.filter(hasKpiWarning).length, longWaits };
}
