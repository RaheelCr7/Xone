import { hasCapability, type UserWithRole } from "@/lib/auth";

export function canViewRequestDetail(
   actor: UserWithRole,
   request: { requestedByUserId: number; projectTeam: { teamLeadUserId: number | null } | null },
): boolean {
   return hasCapability(actor, "canViewAllRequests")
      || hasCapability(actor, "canManageRequests")
      || (hasCapability(actor, "canCreateRequest")
         && (request.requestedByUserId === actor.id || request.projectTeam?.teamLeadUserId === actor.id));
}

export function canProposeToRequest(
   actor: UserWithRole,
   request: { projectTeam: { teamLeadUserId: number | null } | null; status: string },
): boolean {
   if (!actor.isActive || actor.isSuspended) return false;
   if (["FULFILLED", "REJECTED", "CANCELLED"].includes(request.status)) return false;
   if (hasCapability(actor, "canManageRequests")) return true;
   return hasCapability(actor, "canProposeCandidates") && request.projectTeam?.teamLeadUserId === actor.id;
}
