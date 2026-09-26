// Instant answers for the most common questions. They call the SAME authorized tools as the model would and format
// the result deterministically, so they are fast, free and cannot be embellished. Anything else goes to the model.
// Pure module: no Prisma / server-only.

export interface QuickPlan {
   id: string;
   tool: string;
   args: Record<string, unknown>;
   format: (result: unknown) => string;
}

const MAX_ITEMS = 10;
const normalize = (question: string) => question.toLowerCase().replace(/[?!.]/g, " ").replace(/\s+/g, " ").trim();
const rows = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const more = (total: number, linkText: string, href: string) => (total > MAX_ITEMS ? `\n\nand ${total - MAX_ITEMS} more — [${linkText}](${href})` : "");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function formatLeaveToday(result: unknown): string {
   const list = rows(result);
   if (list.length === 0) return "No one is on leave today.";
   const lines = list.slice(0, MAX_ITEMS).map((row) => `- [${text(row.fullName)}](/leave/team) — ${text(row.when)}`);
   return `${plural(list.length, "person is", "people are")} on leave today:\n\n${lines.join("\n")}${more(list.length, "See the team leave calendar", "/leave/team")}`;
}

function formatShared(result: unknown): string {
   const list = rows(result);
   if (list.length === 0) return "Nobody is shared across projects right now.";
   const lines = list.slice(0, MAX_ITEMS).map((row) => `- **${text(row.name)}** — ${Array.isArray(row.projects) ? (row.projects as string[]).join(", ") : ""}`);
   return `${plural(list.length, "person is", "people are")} shared across projects:\n\n${lines.join("\n")}${more(list.length, "Open the Allocation Board", "/resources")}`;
}

function formatBench(result: unknown): string {
   const list = rows(result);
   if (list.length === 0) return "Nobody is on the bench right now.";
   const lines = list.slice(0, MAX_ITEMS).map((row) => `- [${text(row.fullName)}](/resources/${Number(row.id)})${text(row.skills) && text(row.skills) !== "None" ? ` — ${text(row.skills)}` : ""}`);
   return `${plural(list.length, "person is", "people are")} on the bench today:\n\n${lines.join("\n")}${more(list.length, "Open the Bench", "/resources/bench")}`;
}

function formatAttention(result: unknown): string {
   const value = (result ?? {}) as { items?: { severity?: string; title?: string; description?: string }[]; unavailableModules?: string[] };
   const items = value.items ?? [];
   const note = value.unavailableModules && value.unavailableModules.length > 0 ? `\n\nSome information couldn't be loaded right now, so this list may be incomplete.` : "";
   if (items.length === 0) return `Nothing needs your attention right now.${note}`;
   const lines = items.slice(0, MAX_ITEMS).map((item) => `- **${text(item.title)}**${item.description ? ` — ${text(item.description)}` : ""}`);
   return `${plural(items.length, "thing needs", "things need")} your attention:\n\n${lines.join("\n")}${more(items.length, "Open the Attention Centre", "/attention")}${note}`;
}

function formatPerformance(result: unknown): string {
   const value = (result ?? {}) as { currentScore?: string; approvedScoresOnRecord?: number; warningStatus?: string };
   if (!value.currentScore || /^no approved/i.test(value.currentScore)) return "You don't have an approved score yet.";
   const count = value.approvedScoresOnRecord ?? 0;
   return `Your current score is **${value.currentScore}**${count > 0 ? `, based on ${plural(count, "approved review", "approved reviews")}` : ""}. [Open your scorecard](/me)`;
}

function formatReadiness(result: unknown): string {
   const list = rows(result);
   if (list.length === 0) return "Every active project has its leadership in place.";
   const lines = list.slice(0, MAX_ITEMS).map((row) => `- **${text(row.project)}** — ${Array.isArray(row.blockers) ? (row.blockers as string[]).join(" ") : ""}`);
   return `${plural(list.length, "project needs", "projects need")} attention:\n\n${lines.join("\n")}${more(list.length, "Open Project readiness", "/admin/project-readiness")}`;
}

function formatScoringWork(result: unknown): string {
   const value = (result ?? {}) as { periodOpen?: boolean; message?: string; period?: string; waitingForYourScore?: { name?: string; why?: string }[]; ownershipProblems?: { name?: string; problem?: string }[] };
   if (value.periodOpen === false) return text(value.message) || "No review period is open today.";
   const waiting = value.waitingForYourScore ?? [];
   const problems = value.ownershipProblems ?? [];
   const problemNote = problems.length > 0 ? `\n\n${plural(problems.length, "person cannot", "people cannot")} be assigned a scorer yet — an administrator needs to fix their ownership.` : "";
   if (waiting.length === 0) return `You have no reviews waiting for your score${value.period ? ` in ${value.period}` : ""}.${problemNote}`;
   const lines = waiting.slice(0, MAX_ITEMS).map((row) => `- ${text(row.name)} — ${text(row.why)}`);
   return `${plural(waiting.length, "review is", "reviews are")} waiting for your score${value.period ? ` in ${value.period}` : ""}:\n\n${lines.join("\n")}${more(waiting.length, "Open My scoring work", "/team")}${problemNote}`;
}

const PLANS: { id: string; patterns: RegExp[]; tool: string; format: (result: unknown) => string }[] = [
   { id: "leave-today", patterns: [/^who (is|are) (on|away on) leave today$/, /^who is on leave$/, /^who is off today$/], tool: "getLeaveToday", format: formatLeaveToday },
   { id: "shared", patterns: [/^who is shared across projects$/, /^who is shared$/, /^show shared resources$/], tool: "getSharedResources", format: formatShared },
   { id: "bench", patterns: [/^who is on (the )?bench$/, /^show (the )?bench$/, /^who is on bench today$/], tool: "getBenchResources", format: formatBench },
   { id: "attention", patterns: [/^what (requires|needs) my attention$/, /^what needs attention$/], tool: "getMyAttention", format: formatAttention },
   { id: "my-score", patterns: [/^what is my (current )?performance score$/, /^what is my score$/], tool: "getMyPerformance", format: formatPerformance },
   { id: "readiness", patterns: [/^which projects (are )?(missing|without) leadership( setup)?$/, /^which projects have incomplete leadership$/], tool: "getProjectLeadershipReadiness", format: formatReadiness },
   { id: "scoring", patterns: [/^which reviews are waiting for my scoring$/, /^which reviews (do i need|need) to (score|be scored)$/, /^what reviews do i (need to )?score$/], tool: "getMyScoringWork", format: formatScoringWork },
];

/** Only exact, common phrasings are matched; anything with extra words (names, dates, filters) goes to the model. */
export function matchQuickQuestion(question: string): QuickPlan | null {
   const normalized = normalize(question);
   if (normalized.length > 80) return null;
   for (const plan of PLANS) if (plan.patterns.some((pattern) => pattern.test(normalized))) return { id: plan.id, tool: plan.tool, args: {}, format: plan.format };
   return null;
}

export const QUICK_DENIED = "I can't share that with your account.";
export const QUICK_UNAVAILABLE = "That information isn't available right now. Please try again in a moment.";
