// Pure operational-readiness evaluator (no Prisma / server-only). F4.
//
// A project is READY only when its leadership is complete (Development Manager, 1..5 active Team Leads)
// AND every current or future assignment has a valid responsible Team Lead. Nothing here picks a Team Lead:
// missing ownership is reported, never inferred.
import { MAX_TEAM_LEADS_PER_PROJECT, MIN_TEAM_LEADS_PER_PROJECT } from "@/lib/projectLeadershipRules";

export type ReadinessState = "READY" | "BLOCKED";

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
}

export interface ProjectReadiness {
   state: ReadinessState;
   blockers: ReadinessBlocker[];
   missingTeamLeadAssignments: number;
   invalidTeamLeadAssignments: number;
}

export function evaluateOperationalReadiness(input: ProjectReadinessInput): ProjectReadiness {
   const blockers: ReadinessBlocker[] = [];
   if (input.developmentManagerUserId == null) blockers.push({ code: "MISSING_DEVELOPMENT_MANAGER", message: "This project needs a Development Manager." });
   const leads = new Set(input.activeTeamLeadIds).size;
   if (leads < MIN_TEAM_LEADS_PER_PROJECT) blockers.push({ code: "NO_TEAM_LEAD", message: "This project needs at least one Team Lead." });
   if (leads > MAX_TEAM_LEADS_PER_PROJECT) blockers.push({ code: "TOO_MANY_TEAM_LEADS", message: `This project has more than ${MAX_TEAM_LEADS_PER_PROJECT} Team Leads.` });

   const missing = input.assignmentIssues.filter((issue) => issue === "MISSING_TEAM_LEAD").length;
   const invalid = input.assignmentIssues.length - missing;
   if (missing > 0) blockers.push({ code: "ASSIGNMENT_MISSING_TEAM_LEAD", count: missing, message: `${missing} assignment${missing > 1 ? "s need" : " needs"} a responsible Team Lead before scoring can begin.` });
   if (invalid > 0) blockers.push({ code: "ASSIGNMENT_INVALID_TEAM_LEAD", count: invalid, message: `${invalid} assignment${invalid > 1 ? "s have" : " has"} a Team Lead who is inactive or no longer leads this project; change the Team Lead.` });
   return { state: blockers.length === 0 ? "READY" : "BLOCKED", blockers, missingTeamLeadAssignments: missing, invalidTeamLeadAssignments: invalid };
}
