// Pure helpers for the Resource Demand screen (no server-only imports so the client view and tests share them).

export const DUE_SOON_DAYS = 14;

export type DemandStatus = "REQUESTED" | "UNDER_REVIEW" | "PARTIALLY_FULFILLED" | "FULFILLED" | "REJECTED" | "CANCELLED";
export type DemandPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface DemandRequest {
   id: number;
   projectName: string;
   teamName: string | null;
   requestedBy: string;
   role: string | null;
   needed: number;
   filled: number;
   allocationPercentage: number;
   /** Calendar days (YYYY-MM-DD). */
   from: string;
   until: string;
   priority: DemandPriority;
   status: DemandStatus;
   skills: string[];
   proposed: number;
   /** People on the bench with the requested level, or null when no level was requested. */
   benchMatches: number | null;
}

export type DemandTab = "action" | "progress" | "done" | "closed";
export type DemandTile = "crit" | "unmet" | "soon" | "bench";
export type DemandSort = "due" | "priority" | "gap";

export const DEMAND_TABS: { key: DemandTab; label: string }[] = [
   { key: "action", label: "Needs action" },
   { key: "progress", label: "In progress" },
   { key: "done", label: "Filled" },
   { key: "closed", label: "Closed" },
];

export const DEMAND_SORTS: { key: DemandSort; label: string }[] = [
   { key: "due", label: "Due soonest first" },
   { key: "priority", label: "Highest priority first" },
   { key: "gap", label: "Biggest gap first" },
];

export const STATUS_TEXT: Record<DemandStatus, string> = {
   REQUESTED: "New",
   UNDER_REVIEW: "In review",
   PARTIALLY_FULFILLED: "Partly filled",
   FULFILLED: "Filled",
   REJECTED: "Rejected",
   CANCELLED: "Cancelled",
};

export const PRIORITY_TEXT: Record<DemandPriority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" };
const PRIORITY_WEIGHT: Record<DemandPriority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / DAY_MS);

export const isOpen = (r: Pick<DemandRequest, "status">) => r.status === "REQUESTED" || r.status === "UNDER_REVIEW" || r.status === "PARTIALLY_FULFILLED";

export function tabOf(r: Pick<DemandRequest, "status">): DemandTab {
   if (r.status === "REQUESTED") return "action";
   if (r.status === "UNDER_REVIEW" || r.status === "PARTIALLY_FULFILLED") return "progress";
   if (r.status === "FULFILLED") return "done";
   return "closed";
}

export const gapOf = (r: Pick<DemandRequest, "needed" | "filled">) => Math.max(0, r.needed - r.filled);

/** Days from today until the people are needed (negative when already late). */
export function daysUntilNeeded(from: string, todayIso: string): number {
   return dayNumber(from) - dayNumber(todayIso);
}

export interface DueInfo {
   text: string;
   tone: "late" | "soon" | "calm";
}

/** Null for closed requests, where timing no longer matters. */
export function dueInfo(r: Pick<DemandRequest, "status" | "from">, todayIso: string): DueInfo | null {
   if (!isOpen(r)) return null;
   const d = daysUntilNeeded(r.from, todayIso);
   if (d < 0) return { text: d === -1 ? "Needed 1 day ago" : `Needed ${-d} days ago`, tone: "late" };
   if (d === 0) return { text: "Needed today", tone: "soon" };
   if (d <= DUE_SOON_DAYS) return { text: d === 1 ? "Needed in 1 day" : `Needed in ${d} days`, tone: "soon" };
   return { text: "", tone: "calm" };
}

export function matchesQuery(r: DemandRequest, query: string): boolean {
   const q = query.trim().toLowerCase();
   if (!q) return true;
   return [r.projectName, r.teamName, r.requestedBy, r.role, ...r.skills].some((v) => (v ?? "").toLowerCase().includes(q));
}

export function matchesTile(r: DemandRequest, tile: DemandTile, todayIso: string): boolean {
   if (!isOpen(r)) return false;
   if (tile === "crit") return r.priority === "CRITICAL";
   if (tile === "unmet") return gapOf(r) > 0;
   if (tile === "soon") return daysUntilNeeded(r.from, todayIso) <= DUE_SOON_DAYS;
   return gapOf(r) > 0 && (r.benchMatches ?? 0) > 0;
}

export function filterDemand(
   requests: DemandRequest[],
   opts: { tab: DemandTab; tile: DemandTile | null; priority: DemandPriority | null; query: string; todayIso: string },
): DemandRequest[] {
   return requests.filter((r) => (opts.tile ? matchesTile(r, opts.tile, opts.todayIso) : tabOf(r) === opts.tab) && (!opts.priority || r.priority === opts.priority) && matchesQuery(r, opts.query));
}

export function sortDemand(requests: DemandRequest[], sort: DemandSort, todayIso: string): DemandRequest[] {
   const due = (a: DemandRequest, b: DemandRequest) => daysUntilNeeded(a.from, todayIso) - daysUntilNeeded(b.from, todayIso) || a.id - b.id;
   const copy = [...requests];
   if (sort === "priority") return copy.sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority] || due(a, b));
   if (sort === "gap") return copy.sort((a, b) => gapOf(b) - gapOf(a) || due(a, b));
   return copy.sort(due);
}

export interface DemandGroup {
   projectName: string;
   requests: DemandRequest[];
   stillNeeded: number;
}

export function groupByProject(requests: DemandRequest[]): DemandGroup[] {
   const map = new Map<string, DemandRequest[]>();
   for (const r of requests) map.set(r.projectName, [...(map.get(r.projectName) ?? []), r]);
   return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([projectName, list]) => ({ projectName, requests: list, stillNeeded: list.reduce((s, r) => s + (isOpen(r) ? gapOf(r) : 0), 0) }));
}

export interface DemandSummary {
   open: number;
   critical: number;
   stillNeeded: number;
   dueSoon: number;
   benchFillable: number;
}

export function summarise(requests: DemandRequest[], todayIso: string): DemandSummary {
   const open = requests.filter(isOpen);
   return {
      open: open.length,
      critical: open.filter((r) => matchesTile(r, "crit", todayIso)).length,
      stillNeeded: open.reduce((s, r) => s + gapOf(r), 0),
      dueSoon: open.filter((r) => matchesTile(r, "soon", todayIso)).length,
      benchFillable: open.filter((r) => matchesTile(r, "bench", todayIso)).length,
   };
}

export function tabCounts(requests: DemandRequest[]): Record<DemandTab, number> {
   const counts: Record<DemandTab, number> = { action: 0, progress: 0, done: 0, closed: 0 };
   for (const r of requests) counts[tabOf(r)] += 1;
   return counts;
}

export function reviewLabel(r: Pick<DemandRequest, "status" | "needed" | "filled">): string {
   if (r.status === "REQUESTED") return "Start review";
   if (isOpen(r)) return "Find people";
   return "View";
}
