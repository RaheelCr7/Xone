// Pure operational-readiness evaluator (no Prisma / server-only). F4; READY_WITH_GAPS added for
// the org-reporting-hierarchy enhancement.
//
// A project is READY only when its leadership is complete (Development Manager, 1..5 active Team Leads)
// AND every current or future assignment has a valid responsible Team Lead. Nothing here picks a Team Lead:
// missing ownership is reported, never inferred.
//
// A gap is READY_WITH_GAPS rather than BLOCKED when a valid fallback authority still exists for it
// (Development Manager, else the project's Development Department HOD -- the same chain
// src/lib/reporting/authorityCore.ts walks). TOO_MANY_TEAM_LEADS is ambiguity, not absence, so it
// never has a fallback and always blocks.
import { MAX_TEAM_LEADS_PER_PROJECT, MIN_TEAM_LEADS_PER_PROJECT } from "@/lib/projectLeadershipRules";

export type ReadinessState = "READY" | "READY_WITH_GAPS" | "BLOCKED";

export type ReadinessBlockerCode =
   | "MISSING_DEVELOPMENT_MANAGER"
   | "NO_TEAM_LEAD"
   | "TOO_MANY_TEAM_LEADS"
   | "ASSIGNMENT_MISSING_TEAM_LEAD"
   | "ASSIGNMENT_INVALID_TEAM_LEAD";

export interface ReadinessBlocker {
   code: ReadinessBlockerCode;
   message: string;
   /** Number of assignments for the assignment-level blockers. */
   count?: number;
   /** True when a Development Manager or Department HOD fallback still resolves this gap. */
   hasFallback: boolean;
}

export type AssignmentOwnershipIssue = "MISSING_TEAM_LEAD" | "TEAM_LEAD_INACTIVE" | "TEAM_LEAD_NOT_ON_PROJECT";

export interface AssignmentOwnershipInput {
   /** Resolved responsible Team Lead (assignment snapshot, else project team lead) — null when none. */
   responsibleTeamLead: { userId: number; isActive: boolean; leadsProject: boolean } | null;
}

export function classifyAssignmentOwnership(input: AssignmentOwnershipInput): AssignmentOwnershipIssue | null {
   const lead = input.responsibleTeamLead;
   if (!lead) return "MISSING_TEAM_LEAD";
   if (!lead.isActive) return "TEAM_LEAD_INACTIVE";
   if (!lead.leadsProject) return "TEAM_LEAD_NOT_ON_PROJECT";
   return null;
}

export interface ProjectReadinessInput {
   developmentManagerUserId: number | null;
   activeTeamLeadIds: number[];
   /** Issues of the project's current and future assignments (one entry per problem assignment). */
   assignmentIssues: AssignmentOwnershipIssue[];
   /** Whether this project's Development Department currently has an active HOD to fall back to.
    * Defaults to false (no fallback) -- callers that don't yet know about departments keep today's
    * BLOCKED-only behavior. */
   hasDepartmentHodFallback?: boolean;
}

export interface ProjectReadiness {
   state: ReadinessState;
   blockers: ReadinessBlocker[];
   missingTeamLeadAssignments: number;
   invalidTeamLeadAssignments: number;
}

export function evaluateOperationalReadiness(input: ProjectReadinessInput): ProjectReadiness {
   const hasDmFallback = input.developmentManagerUserId != null;
   const hasHodFallback = input.hasDepartmentHodFallback ?? false;
   const gapFallback = hasDmFallback || hasHodFallback;

   const blockers: ReadinessBlocker[] = [];
   if (input.developmentManagerUserId == null) blockers.push({ code: "MISSING_DEVELOPMENT_MANAGER", message: "This project needs a Development Manager.", hasFallback: hasHodFallback });
   const leads = new Set(input.activeTeamLeadIds).size;
   if (leads < MIN_TEAM_LEADS_PER_PROJECT) blockers.push({ code: "NO_TEAM_LEAD", message: "This project needs at least one Team Lead.", hasFallback: gapFallback });
   if (leads > MAX_TEAM_LEADS_PER_PROJECT) blockers.push({ code: "TOO_MANY_TEAM_LEADS", message: `This project has more than ${MAX_TEAM_LEADS_PER_PROJECT} Team Leads.`, hasFallback: false });

   const missing = input.assignmentIssues.filter((issue) => issue === "MISSING_TEAM_LEAD").length;
   const invalid = input.assignmentIssues.length - missing;
   if (missing > 0) blockers.push({ code: "ASSIGNMENT_MISSING_TEAM_LEAD", count: missing, message: `${missing} assignment${missing > 1 ? "s need" : " needs"} a responsible Team Lead before scoring can begin.`, hasFallback: gapFallback });
   if (invalid > 0) blockers.push({ code: "ASSIGNMENT_INVALID_TEAM_LEAD", count: invalid, message: `${invalid} assignment${invalid > 1 ? "s have" : " has"} a Team Lead who is inactive or no longer leads this project; change the Team Lead.`, hasFallback: gapFallback });

   const state: ReadinessState = blockers.length === 0 ? "READY" : blockers.every((b) => b.hasFallback) ? "READY_WITH_GAPS" : "BLOCKED";
   return { state, blockers, missingTeamLeadAssignments: missing, invalidTeamLeadAssignments: invalid };
}
