import { DomainError } from "@/lib/errors";
// Pure Project-leadership rules (no Prisma / server-only) so they are unit-testable.

export const MIN_TEAM_LEADS_PER_PROJECT = 1;
export const MAX_TEAM_LEADS_PER_PROJECT = 5;

export class LeadershipRuleError extends DomainError {
   constructor(message: string) { super(message, "LEADERSHIP_RULE"); }
}

export interface ProjectLeadershipSnapshot {
   developmentManagerUserId: number | null;
   /** Distinct user ids of the active Team Leads (active teams with a lead). */
   activeTeamLeadIds: number[];
}

export function assertCanAddTeamLead(activeTeamLeadIds: number[], candidateUserId: number): void {
   if (activeTeamLeadIds.includes(candidateUserId)) {
      throw new LeadershipRuleError("This user is already a Team Lead on the project.");
   }
   if (activeTeamLeadIds.length >= MAX_TEAM_LEADS_PER_PROJECT) {
      throw new LeadershipRuleError(`A project can have at most ${MAX_TEAM_LEADS_PER_PROJECT} Team Leads.`);
   }
}

export function assertCanRemoveTeamLead(
   activeTeamLeadIds: number[],
   removingUserId: number,
   projectIsOperational: boolean,
): void {
   if (!activeTeamLeadIds.includes(removingUserId)) {
      throw new LeadershipRuleError("This user is not an active Team Lead on the project.");
   }
   if (projectIsOperational && activeTeamLeadIds.length - 1 < MIN_TEAM_LEADS_PER_PROJECT) {
      throw new LeadershipRuleError("An active project needs at least one Team Lead; add a replacement first.");
   }
}

export function evaluateProjectReadiness(snapshot: ProjectLeadershipSnapshot): { ready: boolean; missing: string[] } {
   const missing: string[] = [];
   if (snapshot.developmentManagerUserId == null) missing.push("a Development Manager");
   const leads = new Set(snapshot.activeTeamLeadIds).size;
   if (leads < MIN_TEAM_LEADS_PER_PROJECT) missing.push("at least one Team Lead");
   if (leads > MAX_TEAM_LEADS_PER_PROJECT) missing.push(`no more than ${MAX_TEAM_LEADS_PER_PROJECT} Team Leads`);
   return { ready: missing.length === 0, missing };
}

export function assertProjectReady(snapshot: ProjectLeadershipSnapshot): void {
   const { ready, missing } = evaluateProjectReadiness(snapshot);
   if (!ready) throw new LeadershipRuleError(`Project leadership is incomplete: this project needs ${missing.join(" and ")} before activation.`);
}
