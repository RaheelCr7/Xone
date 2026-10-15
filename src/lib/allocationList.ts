export type ListStatus = "BENCH" | "PARTIALLY_AVAILABLE" | "FULLY_ALLOCATED" | "OVERALLOCATED";
export type ListSort = "free" | "busy" | "name" | "leave";
export type LeaveTone = "danger" | "warning" | "neutral";

export interface ListProject {
   id: number;
   name: string;
   percent: number;
}

export interface ListPerson {
   userId: number;
   name: string;
   role: string;
   discipline: string;
   status: ListStatus;
   /** False for people outside the Project Delivery unit: no project is normal, so they are never shown as bench. */
   requiresProject?: boolean;
   total: number;
   free: number;
   shared: boolean;
   projects: ListProject[];
   leave: { label: string; tone: LeaveTone } | null;
   leaveRank: number | null;
   dragMode: "assign" | "move" | null;
}

export const LIST_SORTS: { key: ListSort; label: string }[] = [
   { key: "free", label: "Most free first" },
   { key: "busy", label: "Most allocated first" },
   { key: "name", label: "Name A to Z" },
   { key: "leave", label: "Leaving soonest" },
];

export const PROJECT_COLORS = ["#378ADD", "#1D9E75", "#D85A30", "#7F77DD", "#D4537E", "#BA7517", "#639922", "#888780"];

export function projectColor(projectId: number): string {
   return PROJECT_COLORS[Math.abs(projectId) % PROJECT_COLORS.length];
}

/** Bar widths as a share of the bar: the real % up to 100, scaled down when a person is over-allocated. */
export function barSegments(person: Pick<ListPerson, "total" | "projects">): { id: number; name: string; percent: number; width: number }[] {
   const base = Math.max(100, person.total);
   return person.projects.map((p) => ({ id: p.id, name: p.name, percent: p.percent, width: Math.round((p.percent / base) * 1000) / 10 }));
}

export function matchesQuery(person: ListPerson, query: string): boolean {
   const q = query.trim().toLowerCase();
   if (!q) return true;
   return [person.name, person.role, person.discipline, ...person.projects.map((p) => p.name)].some((text) => text.toLowerCase().includes(q));
}

export function sortPeople(people: ListPerson[], sort: ListSort): ListPerson[] {
   const byName = (a: ListPerson, b: ListPerson) => a.name.localeCompare(b.name);
   const copy = [...people];
   if (sort === "name") return copy.sort(byName);
   if (sort === "busy") return copy.sort((a, b) => b.total - a.total || byName(a, b));
   if (sort === "leave") {
      return copy.sort((a, b) => (a.leaveRank ?? Number.POSITIVE_INFINITY) - (b.leaveRank ?? Number.POSITIVE_INFINITY) || byName(a, b));
   }
   return copy.sort((a, b) => b.free - a.free || byName(a, b));
}

export function visiblePeople(people: ListPerson[], query: string, sort: ListSort): ListPerson[] {
   return sortPeople(people.filter((p) => matchesQuery(p, query)), sort);
}
