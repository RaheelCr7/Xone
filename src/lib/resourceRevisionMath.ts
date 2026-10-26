import { DomainError } from "@/lib/errors";
// Pure planning for assignment revisions (move / Team Lead change). Reuses the
// existing interval convention: plannedReleaseDate is the FIRST instant the
// allocation is no longer effective (see resourceAllocationMath.ts), so a
// successor starting on that same instant never overlaps its predecessor.

export interface RevisableAssignment {
   startDate: Date;
   plannedReleaseDate: Date | null;
   actualReleaseDate: Date | null;
   status: string;
}

export class RevisionPlanError extends DomainError {
   constructor(message: string) { super(message, "REVISION_PLAN"); }
}

export interface RevisionPlan {
   /** New planned release for the outgoing assignment (== successor start). */
   closeAt: Date;
   successorStart: Date;
   /** Successor's initial status: future start stays PLANNED, otherwise ACTIVE. */
   successorStatus: "PLANNED" | "ACTIVE";
   /** The outgoing assignment's previous release date (kept for audit / TL change inheritance). */
   previousPlannedRelease: Date | null;
}

export function startOfLocalDay(date: Date): Date {
   const copy = new Date(date);
   copy.setHours(0, 0, 0, 0);
   return copy;
}

export function planRevision(current: RevisableAssignment, effectiveDate: Date, now: Date = new Date()): RevisionPlan {
   if (Number.isNaN(effectiveDate.getTime())) throw new RevisionPlanError("A valid effective date is required.");
   if (effectiveDate.getTime() < startOfLocalDay(now).getTime()) {
      throw new RevisionPlanError("The effective date cannot be in the past.");
   }
   if (current.status !== "ACTIVE" && current.status !== "RELEASE_SCHEDULED") {
      throw new RevisionPlanError("Only an active or release-scheduled assignment can be moved or handed over; edit or cancel a planned one instead.");
   }
   if (current.actualReleaseDate) throw new RevisionPlanError("The assignment is already released.");
   if (effectiveDate.getTime() <= current.startDate.getTime()) {
      throw new RevisionPlanError("The effective date must be after the assignment's start date.");
   }
   if (current.plannedReleaseDate && current.plannedReleaseDate.getTime() < effectiveDate.getTime()) {
      throw new RevisionPlanError("The assignment already ends before that date; schedule a future assignment instead.");
   }
   return {
      closeAt: effectiveDate,
      successorStart: effectiveDate,
      successorStatus: effectiveDate.getTime() > now.getTime() ? "PLANNED" : "ACTIVE",
      previousPlannedRelease: current.plannedReleaseDate,
   };
}
