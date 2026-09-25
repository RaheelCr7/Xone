// Pure F2 scoring-ownership decision (no Prisma / server-only). It only interprets an
// F1 effective Resource context; it never reads Resource tables itself.
import type { EffectiveResourceContext } from "@/lib/resource/effectiveContextCore";

/** Origin of a review's scoring owner. LEGACY = recorded before dynamic ownership existed. */
export type ScoringOwnerType = "TEAM_LEAD" | "HOD" | "MANAGER_FALLBACK" | "LEGACY";
export type ScoringResourceState = "SINGLE" | "SHARED" | "BENCH";

export type OwnershipErrorCode =
   | "REVIEW_PERIOD_NOT_FOUND"
   | "TARGET_NOT_ELIGIBLE"
   | "RESOURCE_CONTEXT_UNAVAILABLE"
   | "NO_RESPONSIBLE_TEAM_LEAD"
   | "TEAM_LEAD_INACTIVE"
   | "TEAM_LEAD_NOT_LEADING_PROJECT"
   | "HOD_NOT_CONFIGURED"
   | "HOD_AMBIGUOUS"
   | "SELF_SCORING"
   | "NO_FALLBACK_MANAGER"
   | "FALLBACK_MANAGER_INACTIVE";

export interface PersonRef {
   userId: number;
   fullName: string;
}

export interface ScoringOwnershipSnapshot {
   ownerId: number;
   ownerName: string;
   ownerType: Exclude<ScoringOwnerType, "LEGACY">;
   resourceState: ScoringResourceState;
   /** The instant the F1 Resource context was evaluated for (see ownershipDateForPeriod). */
   ownershipDate: Date;
   /** Set only for a single effective project. */
   projectId: number | null;
   projectName: string | null;
   projectCount: number;
   teamLeadId: number | null;
   developmentManagerId: number | null;
}

export type ScoringOwnershipResult =
   | { status: "RESOLVED"; ownership: ScoringOwnershipSnapshot }
   | { status: "UNRESOLVED"; code: OwnershipErrorCode; message: string };

export interface OwnershipDecisionInput {
   targetUserId: number;
   ownershipDate: Date;
   context: EffectiveResourceContext;
   /** Active, non-suspended users whose staff role is top of hierarchy (the Head of Delivery). */
   hodCandidates: PersonRef[];
   /** The target's direct manager: the pre-F2 owner, kept only for people with no effective project. */
   fallbackManager: (PersonRef & { isActive: boolean }) | null;
}

/**
 * ReviewPeriod.endDate is exclusive everywhere else in the codebase, so the
 * period's own final instant is endDate - 1 ms. Evaluating exactly at endDate
 * would let a change that takes effect on the following period's first
 * instant leak into this period.
 */
export function ownershipDateForPeriod(period: { endDate: Date }): Date {
   return new Date(period.endDate.getTime() - 1);
}

const unresolved = (code: OwnershipErrorCode, message: string): ScoringOwnershipResult => ({ status: "UNRESOLVED", code, message });

export function decideScoringOwnership(input: OwnershipDecisionInput): ScoringOwnershipResult {
   const { context, targetUserId, ownershipDate } = input;
   const count = context.assignments.length;

   if (count >= 2) {
      if (input.hodCandidates.length === 0) {
         return unresolved("HOD_NOT_CONFIGURED", "This resource is shared across projects and is scored by the Head of Delivery, but no active Head of Delivery is configured.");
      }
      if (input.hodCandidates.length > 1) {
         return unresolved("HOD_AMBIGUOUS", "This resource is shared across projects, but more than one active Head of Delivery is configured; exactly one is required.");
      }
      const hod = input.hodCandidates[0];
      if (hod.userId === targetUserId) return unresolved("SELF_SCORING", "The Head of Delivery cannot score themselves.");
      return {
         status: "RESOLVED",
         ownership: {
            ownerId: hod.userId, ownerName: hod.fullName, ownerType: "HOD", resourceState: "SHARED", ownershipDate,
            projectId: null, projectName: null, projectCount: count, teamLeadId: null, developmentManagerId: null,
         },
      };
   }

   if (count === 1) {
      const assignment = context.assignments[0];
      const lead = assignment.responsibleTeamLead;
      if (!lead) return unresolved("NO_RESPONSIBLE_TEAM_LEAD", `This assignment needs a responsible Team Lead before scoring can begin (${assignment.projectName}). An administrator can set it under Project readiness.`);
      if (!lead.isActive) return unresolved("TEAM_LEAD_INACTIVE", `The responsible Team Lead on ${assignment.projectName} is not an active user.`);
      if (!lead.leadsProject) return unresolved("TEAM_LEAD_NOT_LEADING_PROJECT", `The responsible Team Lead is no longer a Team Lead on ${assignment.projectName}.`);
      if (lead.userId === targetUserId) return unresolved("SELF_SCORING", "A person cannot be scored by themselves.");
      return {
         status: "RESOLVED",
         ownership: {
            ownerId: lead.userId, ownerName: lead.fullName, ownerType: "TEAM_LEAD", resourceState: "SINGLE", ownershipDate,
            projectId: assignment.projectId, projectName: assignment.projectName, projectCount: 1,
            teamLeadId: lead.userId, developmentManagerId: assignment.developmentManager?.userId ?? null,
         },
      };
   }

   // Bench: F2 adds no new rule. The pre-F2 owner (the direct manager) is kept.
   const manager = input.fallbackManager;
   if (!manager) return unresolved("NO_FALLBACK_MANAGER", "This person has no effective project and no direct manager, so nobody owns their score.");
   if (!manager.isActive) return unresolved("FALLBACK_MANAGER_INACTIVE", "This person's direct manager is not an active user.");
   if (manager.userId === targetUserId) return unresolved("SELF_SCORING", "A person cannot be scored by themselves.");
   return {
      status: "RESOLVED",
      ownership: {
         ownerId: manager.userId, ownerName: manager.fullName, ownerType: "MANAGER_FALLBACK", resourceState: "BENCH", ownershipDate,
         projectId: null, projectName: null, projectCount: 0, teamLeadId: null, developmentManagerId: null,
      },
   };
}

export interface StoredOwnership {
   ownerType: ScoringOwnerType | null;
   resourceState: ScoringResourceState | null;
   projectName: string | null;
   projectCount: number | null;
}

/** Short human explanation of a stored ownership snapshot. Never exposes internal ids. */
export function describeOwnership(stored: StoredOwnership): string {
   switch (stored.ownerType) {
      case "TEAM_LEAD": return stored.projectName ? `Responsible Team Lead — ${stored.projectName}` : "Responsible Team Lead";
      case "HOD": return `Head of Delivery — shared across ${stored.projectCount ?? 2} projects`;
      case "MANAGER_FALLBACK": return "Direct manager — not assigned to a project";
      case "LEGACY":
      default: return "Recorded before dynamic scoring ownership";
   }
}
