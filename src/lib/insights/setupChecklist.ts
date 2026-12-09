import { SCORING_ENABLED } from "@/lib/features";
/**
 * Admin setup checklist: turns the V1 reconciliation findings into an ordered "what to fix next" list.
 * Read-only; each step links to the page where it is fixed.
 */
import "server-only";
import { prisma } from "@/lib/prisma";
import { runV1Reconciliation, type Finding } from "@/lib/reconcile/v1Reconcile";

type StepState = "DONE" | "TODO" | "REVIEW";
export interface SetupStep { id: string; title: string; state: StepState; detail: string; href: string }

const DONE = "Nothing to do.";

export function buildSetupSteps(findings: Finding[], extras: { holidaysThisYear: number }): SetupStep[] {
   const pick = (test: (finding: Finding) => boolean) => findings.filter((finding) => finding.level !== "PASS" && test(finding));
   const step = (id: string, title: string, href: string, matches: Finding[], extraReview?: string): SetupStep => {
      const blockers = matches.filter((finding) => finding.level === "BLOCKER");
      const warnings = matches.filter((finding) => finding.level === "WARNING");
      if (blockers.length > 0) return { id, title, href, state: "TODO", detail: blockers.map((finding) => finding.message).join(" ").slice(0, 400) };
      if (warnings.length > 0 || extraReview) return { id, title, href, state: "REVIEW", detail: [...warnings.map((finding) => finding.message), extraReview].filter(Boolean).join(" ").slice(0, 400) };
      return { id, title, href, state: "DONE", detail: DONE };
   };
   return [
      step("hod", "One Head of Delivery", "/admin/users", pick((f) => f.area === "hierarchy" && /Head of Delivery/.test(f.message))),
      step("leadership", "Every project has a Development Manager and Team Leads", "/admin/projects", pick((f) => f.area === "projects" && /Development Manager|Team Lead\b|more than/.test(f.message) && !/assignment/.test(f.message) && !/BLOCKED/.test(f.message))),
      step("owners", "Every assignment has a responsible Team Lead", "/admin/project-readiness", pick((f) => (f.area === "projects" && /assignment/.test(f.message)) || (f.area === "performance" && /Team Lead ownership/.test(f.message)))),
      step("templates", "KPI templates for every scored role", "/admin/kpis", pick((f) => /KPI template/.test(f.message))),
      step("period", "An open review period", "/admin/kpis", pick((f) => f.area === "performance" && /review period/i.test(f.message))),
      step("capability", "Scoring owners can open their scoring work", "/admin/admin-roles", pick((f) => /Performance capability/.test(f.message))),
      step("leave", "Leave types and company holidays", "/admin/holidays", pick((f) => f.area === "leave"), extras.holidaysThisYear === 0 ? "No company holidays are set for this year." : undefined),
   ];
}

export async function getSetupChecklist(now: Date = new Date()): Promise<SetupStep[]> {
   const year = now.getUTCFullYear();
   const [findings, holidaysThisYear] = await Promise.all([
      runV1Reconciliation({ now }),
      prisma.holiday.count({ where: { date: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } } }),
   ]);
   return buildSetupSteps(findings, { holidaysThisYear }).filter(step => SCORING_ENABLED || !["templates", "period", "capability"].includes(step.id));
}
