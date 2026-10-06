// Pure reporting logic — no Prisma or server-only imports so it runs in the client component and in unit tests.

export type ReportStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ReportRating = "MET" | "PARTIAL" | "NOT_MET";

export interface ReportScore {
  id: number;
  period: string;
  status: ReportStatus;
  percent: number;
  scorer: string;
  comment: string | null;
  submittedOn: string;
  items: { text: string; rating: ReportRating }[];
}

export interface ReportPerson {
  id: number;
  name: string;
  username: string;
  subtitle: string;
  department: string | null;
  imageUrl: string | null;
  isSelf: boolean;
  /** Newest first. */
  scores: ReportScore[];
}

export interface ReportProject {
  id: number;
  code: string;
  name: string;
  status: string;
  start: string | null;
  end: string | null;
  developmentManager: string | null;
  projectManager: string | null;
  /** Assigned people outside the viewer's scoring scope, so the roll-up can say it is partial. */
  hiddenMembers: number;
  teams: { name: string; lead: string | null; memberIds: number[] }[];
}

export const LATEST = "latest";
export const STRONG_PERCENT = 85;

export type Band = "strong" | "ok" | "low" | "none";
export type ReviewState = ReportStatus | "NONE";

export function scoreForPeriod(person: ReportPerson, period: string): ReportScore | null {
  if (period === LATEST) return person.scores[0] ?? null;
  return person.scores.find((s) => s.period === period) ?? null;
}

export function stateOf(score: ReportScore | null): ReviewState {
  return score ? score.status : "NONE";
}

export function bandOf(percent: number | null, threshold: number): Band {
  if (percent === null) return "none";
  if (percent >= Math.max(STRONG_PERCENT, threshold)) return "strong";
  if (percent >= threshold) return "ok";
  return "low";
}

/** Percentages of the latest `count` reviews, oldest first, for a sparkline. */
export function trendOf(person: ReportPerson, count = 6): number[] {
  return person.scores
    .slice(0, count)
    .map((s) => Math.round(s.percent))
    .reverse();
}

/** True when the last `streak` reviews (newest first) are all below the threshold. */
export function hasLowStreak(person: ReportPerson, threshold: number, streak: number): boolean {
  if (streak < 1 || person.scores.length < streak) return false;
  return person.scores.slice(0, streak).every((s) => s.percent < threshold);
}

export interface PeopleSummary {
  reviewed: number;
  average: number | null;
  awaitingApproval: number;
  changesRequested: number;
  noReview: number;
  belowTarget: number;
}

export function summarizePeople(people: ReportPerson[], period: string, threshold: number): PeopleSummary {
  let total = 0;
  const summary: PeopleSummary = { reviewed: 0, average: null, awaitingApproval: 0, changesRequested: 0, noReview: 0, belowTarget: 0 };
  for (const person of people) {
    const score = scoreForPeriod(person, period);
    if (!score) {
      summary.noReview += 1;
      continue;
    }
    summary.reviewed += 1;
    total += score.percent;
    if (score.status === "PENDING") summary.awaitingApproval += 1;
    if (score.status === "REJECTED") summary.changesRequested += 1;
    if (score.percent < threshold) summary.belowTarget += 1;
  }
  if (summary.reviewed > 0) summary.average = Math.round(total / summary.reviewed);
  return summary;
}

export type AttentionKind = "changes_requested" | "low_streak" | "no_review" | "awaiting_approval";

export interface AttentionItem {
  personId: number;
  kind: AttentionKind;
  message: string;
}

const ATTENTION_ORDER: Record<AttentionKind, number> = {
  changes_requested: 0,
  low_streak: 1,
  no_review: 2,
  awaiting_approval: 3,
};

export function attentionItems(people: ReportPerson[], period: string, threshold: number, streak: number): AttentionItem[] {
  const items: AttentionItem[] = [];
  const periodLabel = period === LATEST ? "recorded yet" : `for ${period}`;
  for (const person of people) {
    const score = scoreForPeriod(person, period);
    if (!score) {
      items.push({ personId: person.id, kind: "no_review", message: `No review ${periodLabel}` });
    } else if (score.status === "REJECTED") {
      items.push({ personId: person.id, kind: "changes_requested", message: `Changes requested on ${score.period}, waiting on ${score.scorer}` });
    } else if (score.status === "PENDING") {
      items.push({ personId: person.id, kind: "awaiting_approval", message: `${score.period} submitted ${score.submittedOn}, awaiting approval` });
    }
    if (hasLowStreak(person, threshold, streak)) {
      items.push({ personId: person.id, kind: "low_streak", message: `Below ${threshold}% for the last ${streak} review${streak === 1 ? "" : "s"}` });
    }
  }
  return items.sort((a, b) => ATTENTION_ORDER[a.kind] - ATTENTION_ORDER[b.kind] || a.personId - b.personId);
}

export interface ProjectMember {
  person: ReportPerson;
  score: ReportScore | null;
}

export interface ProjectRollup {
  teams: { name: string; lead: string | null; members: ProjectMember[] }[];
  memberCount: number;
  reviewed: number;
  average: number | null;
  onTargetPercent: number | null;
  bands: Record<Band, number>;
  outstanding: number;
}

/** A project has no score of its own: it is the average of its visible members' scores for the period. */
export function projectRollup(
  project: ReportProject,
  peopleById: Map<number, ReportPerson>,
  period: string,
  threshold: number,
): ProjectRollup {
  const bands: Record<Band, number> = { strong: 0, ok: 0, low: 0, none: 0 };
  let total = 0;
  let reviewed = 0;
  let onTarget = 0;
  let outstanding = 0;
  let memberCount = 0;

  const teams = project.teams.map((team) => {
    const members: ProjectMember[] = [];
    for (const id of team.memberIds) {
      const person = peopleById.get(id);
      if (!person) continue;
      const score = scoreForPeriod(person, period);
      members.push({ person, score });
      memberCount += 1;
      const band = bandOf(score ? score.percent : null, threshold);
      bands[band] += 1;
      if (score) {
        reviewed += 1;
        total += score.percent;
        if (score.percent >= threshold) onTarget += 1;
        if (score.status !== "APPROVED") outstanding += 1;
      } else {
        outstanding += 1;
      }
    }
    return { name: team.name, lead: team.lead, members };
  });

  return {
    teams,
    memberCount,
    reviewed,
    average: reviewed > 0 ? Math.round(total / reviewed) : null,
    onTargetPercent: reviewed > 0 ? Math.round((100 * onTarget) / reviewed) : null,
    bands,
    outstanding,
  };
}

export const STATE_LABEL: Record<ReviewState, string> = {
  APPROVED: "Approved",
  PENDING: "Pending",
  REJECTED: "Changes requested",
  NONE: "No review",
};

export const PROJECT_STATUS_LABEL: Record<string, string> = {
  PLANNED: "Planned",
  ACTIVE: "Active",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
