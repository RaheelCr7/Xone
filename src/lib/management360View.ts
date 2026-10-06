import type { DepartmentBreakdown, Management360Summary, RoleBreakdown, TeamLeadComparison } from "@/lib/insights/management360";

export type Tone = "good" | "warn" | "bad" | "muted";

export function workloadWord(percent: number | null): string {
   if (percent === null) return "Not available";
   if (percent > 100) return "Overloaded";
   if (percent >= 85) return "Very busy";
   if (percent >= 60) return "Good balance";
   if (percent > 0) return "Has room";
   return "Free";
}

export function workloadTone(percent: number | null): Tone {
   if (percent === null) return "muted";
   if (percent > 100) return "bad";
   if (percent >= 85) return "warn";
   return "good";
}

export function averageWorkload(totalAllocation: number, resources: number): number | null {
   return resources > 0 ? Math.round(totalAllocation / resources) : null;
}

export interface ScoreChip {
   text: string;
   tone: Tone;
}

// Only "low" is judged, and only against the company's own review-trigger threshold from Settings.
export function scoreChip(avgScore: number | null, dangerThresholdPercent: number, scoresAvailable: boolean): ScoreChip {
   if (!scoresAvailable) return { text: "Unavailable", tone: "muted" };
   if (avgScore === null) return { text: "No scores", tone: "muted" };
   if (avgScore < dangerThresholdPercent) return { text: `Low · ${avgScore}%`, tone: "bad" };
   return { text: `${avgScore}%`, tone: "good" };
}

export interface GroupRow {
   key: string;
   name: string;
   resources: number;
   workloadPercent: number | null;
   workloadWord: string;
   workloadTone: Tone;
   scoreChip: ScoreChip;
   avgScoreText: string;
   headsUp: string;
}

interface BuildOptions {
   dangerThresholdPercent: number;
   resourcesAvailable: boolean;
   scoresAvailable: boolean;
}

function baseRow(key: string, name: string, resources: number, totalAllocation: number, avgScore: number | null, headsUp: string, options: BuildOptions): GroupRow {
   const percent = options.resourcesAvailable ? averageWorkload(totalAllocation, resources) : null;
   return {
      key,
      name,
      resources,
      workloadPercent: percent,
      workloadWord: workloadWord(percent),
      workloadTone: workloadTone(percent),
      scoreChip: scoreChip(avgScore, options.dangerThresholdPercent, options.scoresAvailable),
      avgScoreText: !options.scoresAvailable ? "Unavailable" : avgScore === null ? "No scores yet" : `${avgScore}%`,
      headsUp,
   };
}

function plural(count: number, one: string, many = `${one}s`): string {
   return `${count} ${count === 1 ? one : many}`;
}

export function departmentRows(departments: DepartmentBreakdown[], options: BuildOptions): GroupRow[] {
   return departments.map((d) => {
      const parts = options.resourcesAvailable ? [d.bench > 0 ? `${d.bench} free` : "", d.overallocated > 0 ? `${d.overallocated} overloaded` : ""].filter(Boolean) : [];
      return baseRow(`dept-${d.departmentName}`, d.departmentName, d.resources, d.totalAllocation, d.avgKpi, parts.length ? parts.join(" · ") : "Nothing to flag", options);
   });
}

export function roleRows(roles: RoleBreakdown[], options: BuildOptions): GroupRow[] {
   return roles.map((r) =>
      baseRow(`role-${r.roleName}`, r.roleName, r.resources, r.totalAllocation, r.avgKpi, r.openDemand > 0 ? plural(r.openDemand, "open request") : "No open requests", options),
   );
}

export function teamLeadRows(leads: TeamLeadComparison[], options: BuildOptions): GroupRow[] {
   return leads.map((t) => {
      const parts = [t.pendingReviews > 0 ? `${plural(t.pendingReviews, "score")} waiting` : "", t.reviewTriggered > 0 ? `${t.reviewTriggered} need review` : ""].filter(Boolean);
      return baseRow(`tl-${t.teamLeadId}`, t.teamLeadName, t.resources, t.totalAllocation, t.avgKpi, parts.length ? parts.join(" · ") : "All caught up", options);
   });
}

export interface NeedsYouItem {
   key: string;
   count: number;
   title: string;
   subtitle: string;
   action: string;
   href: string;
   tone: "bad" | "warn";
}

// Items with a zero or unavailable count are left out, so the list is exactly "what needs you".
export function needsYouItems(summary: Management360Summary): NeedsYouItem[] {
   const items: NeedsYouItem[] = [];
   const review = summary.performance.reviewTriggered;
   if (review) {
      items.push({
         key: "review",
         count: review,
         title: review === 1 ? "Person needs a performance review" : "People need a performance review",
         subtitle: "Their scores stayed low for several reviews in a row",
         action: "See who",
         href: "/analytics/workforce-performance?performanceStatus=REVIEW_TRIGGERED",
         tone: "bad",
      });
   }
   const urgent = summary.demand.criticalRequests;
   if (urgent) {
      items.push({
         key: "urgent",
         count: urgent,
         title: urgent === 1 ? "Urgent request for people" : "Urgent requests for people",
         subtitle: "Teams are waiting on these",
         action: "Open requests",
         href: "/admin/resource-demand",
         tone: "bad",
      });
   }
   const overloaded = summary.workforce.overallocated;
   if (overloaded) {
      items.push({
         key: "overloaded",
         count: overloaded,
         title: overloaded === 1 ? "Person is overloaded" : "People are overloaded",
         subtitle: "Booked for more than 100% of their time",
         action: "Fix on the board",
         href: "/resources?status=OVERALLOCATED",
         tone: "warn",
      });
   }
   return items;
}

export function heroHeadline(itemCount: number): string {
   if (itemCount === 0) return "Nothing needs your attention right now";
   return itemCount === 1 ? "1 thing needs your attention" : `${itemCount} things need your attention`;
}

export function scoreSegments(summary: Management360Summary["performance"]): { onTrack: number; caution: number; review: number } | null {
   const { onTrack, caution, reviewTriggered } = summary;
   if (onTrack === null || caution === null || reviewTriggered === null) return null;
   const total = onTrack + caution + reviewTriggered;
   if (total === 0) return null;
   return { onTrack: (onTrack / total) * 100, caution: (caution / total) * 100, review: (reviewTriggered / total) * 100 };
}
