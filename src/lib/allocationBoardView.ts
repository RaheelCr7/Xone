// Pure helpers for the project-columns allocation board. No Prisma / server-only imports so the
// client component and unit tests can both use them. Dates are yyyy-mm-dd strings (UTC day), the
// same convention the person page's move / release forms already use.

export const COLUMN_LIMIT = 4;

export interface BoardPerson {
   userId: number;
   name: string;
   /** Level or job title (already gated by the viewer's permissions) plus discipline label. */
   subtitle: string;
   discipline: string | null;
   total: number;
}

export interface BoardCard {
   /** Approved time off intersecting this assignment in the next 90 days. */
   timeOff?: { id: number; label: string }[];
   key: string;
   userId: number;
   /** Present for every card; for a future-dated card it is the future assignment. */
   assignmentId: number;
   projectId: number;
   percent: number;
   teamLeadUserId: number | null;
   teamLeadName: string | null;
   /** Earliest allowed move date / release date for this assignment. */
   moveMin: string;
   releaseMin: string;
   releaseDefault: string;
   releaseMax?: string;
   status: "ACTIVE" | "RELEASE_SCHEDULED" | "PLANNED";
   canMove: boolean;
   canRelease: boolean;
   /** This assignment ends on `on` (a release, or a move to `toProject`). `revert` says how to keep them. */
   leaves: { on: string; toProject: string | null; revert: "transfer" | "release" } | null;
   /** A future-dated assignment. `cancelAssignmentId` is the assignment to revert when it came from a move. */
   starts: { on: string; cancelAssignmentId: number | null } | null;
}

interface BoardTeamLead {
   userId: number;
   name: string;
}

export interface BoardColumn {
   /** Distinct resources and named leaders, independent of capacity percentages. */
   peopleCount?: number;
   projectId: number;
   name: string;
   leadsText: string;
   datesText: string;
   /** Whether a person can be dropped here (project has a Development Manager and an active Team Lead). */
   assignable: boolean;
   teamLeads: BoardTeamLead[];
   openRequests: number;
   openRequestRoles: string[];
   cards: BoardCard[];
}

export interface BoardFilters {
   query: string;
   discipline: string | null;
   overloadedOnly: boolean;
}

export function isOverloaded(total: number): boolean {
   return total > 100;
}

export function matchesFilters(person: Pick<BoardPerson, "name" | "subtitle" | "discipline" | "total">, filters: BoardFilters): boolean {
   const query = filters.query.trim().toLowerCase();
   if (query && !`${person.name} ${person.subtitle}`.toLowerCase().includes(query)) return false;
   if (filters.discipline && person.discipline !== filters.discipline) return false;
   if (filters.overloadedOnly && !isOverloaded(person.total)) return false;
   return true;
}

export function filtersActive(filters: BoardFilters): boolean {
   return Boolean(filters.query.trim() || filters.discipline || filters.overloadedOnly);
}

/** Overloaded people first, then the biggest share of this project, then name. Future-dated cards last. */
export function sortColumnCards(cards: BoardCard[], totals: Map<number, number>, names: Map<number, string>): BoardCard[] {
   const rank = (card: BoardCard) => (card.starts ? 2 : isOverloaded(totals.get(card.userId) ?? 0) ? 0 : 1);
   return [...cards].sort((a, b) =>
      rank(a) - rank(b)
      || b.percent - a.percent
      || (names.get(a.userId) ?? "").localeCompare(names.get(b.userId) ?? ""),
   );
}

/** Most free time first, then name. */
export function sortRoomPeople<T extends { total: number; name: string }>(people: T[]): T[] {
   return [...people].sort((a, b) => a.total - b.total || a.name.localeCompare(b.name));
}

/** Collapse only when it saves at least two cards, so "+1 more" never replaces a single card. */
export function collapseCards<T>(cards: T[], expanded: boolean, limit = COLUMN_LIMIT): { shown: T[]; hidden: number } {
   if (expanded || cards.length <= limit + 1) return { shown: cards, hidden: 0 };
   return { shown: cards.slice(0, limit), hidden: cards.length - limit };
}

/** Sum of the shares on a project expressed in full-time people, one decimal. */
export function fullTimePeople(percents: number[]): number {
   return Math.round(percents.reduce((sum, p) => sum + p, 0) / 10) / 10;
}

export function peopleCountText(count: number): string {
   return count === 1 ? "1 person" : `${count} people`;
}

export type PanelMode = "move" | "assign" | "release";

/** What the person's total becomes if the change is saved. */
export function bookedAfter(mode: PanelMode, total: number, currentPercent: number, enteredPercent: number): number {
   if (mode === "release") return Math.max(0, total - currentPercent);
   // Entering less than the current share keeps the rest on the old project, so the total does not change.
   if (mode === "move") return total - currentPercent + Math.max(enteredPercent, currentPercent);
   return total + enteredPercent;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(iso: string): string {
   const [, month, day] = iso.split("-").map(Number);
   return `${day} ${MONTHS[month - 1]}`;
}

export function datesText(startIso: string | null, endIso: string | null): string {
   if (startIso && endIso) {
      const sameYear = startIso.slice(0, 4) === endIso.slice(0, 4);
      return sameYear
         ? `${MONTHS[Number(startIso.slice(5, 7)) - 1]} to ${MONTHS[Number(endIso.slice(5, 7)) - 1]} ${endIso.slice(0, 4)}`
         : `${MONTHS[Number(startIso.slice(5, 7)) - 1]} ${startIso.slice(0, 4)} to ${MONTHS[Number(endIso.slice(5, 7)) - 1]} ${endIso.slice(0, 4)}`;
   }
   if (startIso) return `From ${shortDate(startIso)} ${startIso.slice(0, 4)}`;
   if (endIso) return `Until ${shortDate(endIso)} ${endIso.slice(0, 4)}`;
   return "";
}

export function leadsText(names: string[]): string {
   if (names.length === 0) return "";
   if (names.length === 1) return `Lead: ${names[0]}`;
   if (names.length === 2) return `Leads: ${names[0]}, ${names[1]}`;
   return `Leads: ${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function openRequestText(count: number): string {
   return count === 1 ? "Needs 1 person" : `Needs ${count} people`;
}

export function addDays(iso: string, days: number): string {
   return new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

export function maxDate(a: string, b: string): string {
   return a > b ? a : b;
}

export function firstName(name: string): string {
   return name.split(" ")[0] ?? name;
}

/** What a partial move leaves behind: the share that stays on the old project. */
export function remainderOf(currentPercent: number, enteredPercent: number): number {
   return Number.isFinite(enteredPercent) ? Math.max(0, currentPercent - enteredPercent) : 0;
}

export function resultMessage(
   kind: "move" | "assign" | "release", name: string, projectName: string, effectiveIso: string, todayIso: string,
   stays?: { projectName: string; percent: number } | null,
): string {
   const first = firstName(name);
   const later = effectiveIso > todayIso;
   if (kind === "move" && stays && stays.percent > 0) {
      return later
         ? `${first} will split from ${shortDate(effectiveIso)}: ${stays.percent}% stays on ${stays.projectName}, the rest moves to ${projectName}.`
         : `${first} now splits time: ${stays.percent}% stays on ${stays.projectName}, the rest is on ${projectName}.`;
   }
   if (kind === "release") return later ? `${first} will leave ${projectName} on ${shortDate(effectiveIso)}.` : `${first} was released from ${projectName}.`;
   if (kind === "assign") return later ? `${first} will join ${projectName} on ${shortDate(effectiveIso)}.` : `${first} was assigned to ${projectName}.`;
   return later ? `${first} will move to ${projectName} on ${shortDate(effectiveIso)}.` : `${first} moved to ${projectName}.`;
}

/** What the same-page board actions hand back to the client (never a redirect). */
export type BoardActionResult =
   | { ok: true; message: string; undo?: { assignmentId: number; kind: "transfer" | "release" } }
   | { ok: false; error: string };

export interface BoardChange {
   kind: PanelMode;
   userId: number;
   /** The assignment being moved / released. Null for a plain assign. */
   assignmentId: number | null;
   targetProjectId: number | null;
   teamLeadUserId: number | null;
   percent: number;
   /** yyyy-mm-dd */
   date: string;
   confirmationToken?: string;
}
