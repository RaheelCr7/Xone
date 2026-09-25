// Pure approver decision (no Prisma). The approver is the requester's DIRECT organizational manager,
// never a project Team Lead. When there is no usable direct manager the existing top-of-hierarchy
// behaviour applies (a single active top-level user); anything else fails closed.

export interface ApproverPerson {
   userId: number;
   fullName: string;
   /** active AND not suspended */
   active: boolean;
}

export type ApproverSource = "DIRECT_MANAGER" | "TOP_OF_HIERARCHY";

export type ApproverDecision =
   | { status: "RESOLVED"; approverId: number; approverName: string; source: ApproverSource }
   | { status: "UNRESOLVED"; code: "NO_APPROVER" | "AMBIGUOUS_APPROVER"; message: string };

export function decideLeaveApprover(input: {
   requesterId: number;
   directManager: ApproverPerson | null;
   topOfHierarchy: ApproverPerson[];
}): ApproverDecision {
   const { requesterId, directManager } = input;
   if (directManager && directManager.active && directManager.userId !== requesterId) {
      return { status: "RESOLVED", approverId: directManager.userId, approverName: directManager.fullName, source: "DIRECT_MANAGER" };
   }
   const candidates = input.topOfHierarchy.filter((person) => person.active && person.userId !== requesterId);
   if (candidates.length === 1) {
      return { status: "RESOLVED", approverId: candidates[0].userId, approverName: candidates[0].fullName, source: "TOP_OF_HIERARCHY" };
   }
   if (candidates.length > 1) {
      return {
         status: "UNRESOLVED",
         code: "AMBIGUOUS_APPROVER",
         message: "Your account has no active direct manager and more than one top-level approver exists. Ask an administrator to set your reporting manager.",
      };
   }
   return {
      status: "UNRESOLVED",
      code: "NO_APPROVER",
      message: "Your account has no active direct manager and no top-level approver is available. Ask an administrator to set your reporting manager.",
   };
}

/** May `actorId` decide a request? Only the snapshot approver, never the requester. */
export function canDecideLeave(params: { actorId: number; requesterId: number; approverId: number | null }): boolean {
   return params.approverId !== null && params.actorId === params.approverId && params.actorId !== params.requesterId;
}
