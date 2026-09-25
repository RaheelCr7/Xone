import "server-only";
import type { UserWithRole } from "@/lib/auth";
import { hasCapability } from "@/lib/auth";
import { backfillAssignmentTeamLeadsAs, type BackfillItem, type BackfillOutcome } from "@/lib/project/readiness";
import { ResourceCommandError } from "@/lib/resourceAssignments";

export const canViewReadiness = (actor: UserWithRole): boolean =>
   hasCapability(actor, "canViewProjects") || hasCapability(actor, "canViewAllResources") || hasCapability(actor, "canManagePerformance") || hasCapability(actor, "canEditAssignment");

export const canBackfillTeamLeads = (actor: UserWithRole): boolean => hasCapability(actor, "canEditAssignment");

/** Capability-gated entry point used by the Admin UI. */
export async function backfillAssignmentTeamLeads(actor: UserWithRole, items: BackfillItem[]): Promise<BackfillOutcome[]> {
   if (!canBackfillTeamLeads(actor)) throw new ResourceCommandError("You do not have permission to assign responsible Team Leads.");
   return backfillAssignmentTeamLeadsAs(actor.id, items);
}
