// Pure helpers for the existing WeeklyScore.revisionHistory JSON (no Prisma / server-only).

export type RevisionKind = "SUPERSEDED_SUBMISSION" | "MANAGEMENT_OVERRIDE";

export interface RevisionRating {
   templateItemId: number | null;
   kpiText: string;
   rating: string;
}

export interface RevisionEntry {
   kind: RevisionKind;
   /** The revision number that this entry preserves (the state before the change). */
   revision: number | null;
   status: string | null;
   averagePercent: number | null;
   comment: string | null;
   scorerId: number | null;
   scoringOwnerType: string | null;
   ratings: RevisionRating[];
   at: string | null;
   /** Management overrides only. */
   overriddenById?: number | null;
   overrideReason?: string | null;
   after?: { averagePercent: number; comment: string | null; ratings: RevisionRating[] };
   rejectionNote: string | null;
}

function asRatings(value: unknown): RevisionRating[] {
   if (!Array.isArray(value)) return [];
   return value.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      return [{
         templateItemId: typeof row.templateItemId === "number" ? row.templateItemId : null,
         kpiText: typeof row.kpiText === "string" ? row.kpiText : "",
         rating: typeof row.rating === "string" ? row.rating : "",
      }];
   });
}

/** Tolerant parse: corrupt or legacy JSON never breaks a page. Oldest first. */
export function parseRevisionHistory(json: string | null): RevisionEntry[] {
   if (!json) return [];
   let parsed: unknown;
   try {
      parsed = JSON.parse(json);
   } catch {
      return [];
   }
   if (!Array.isArray(parsed)) return [];
   return parsed.flatMap((raw): RevisionEntry[] => {
      if (!raw || typeof raw !== "object") return [];
      const row = raw as Record<string, unknown>;
      const kind: RevisionKind = row.kind === "MANAGEMENT_OVERRIDE" ? "MANAGEMENT_OVERRIDE" : "SUPERSEDED_SUBMISSION";
      const after = row.after && typeof row.after === "object" ? row.after as Record<string, unknown> : null;
      return [{
         kind,
         revision: typeof row.revision === "number" ? row.revision : null,
         status: typeof row.status === "string" ? row.status : null,
         averagePercent: typeof row.averagePercent === "number" ? row.averagePercent : null,
         comment: typeof row.comment === "string" ? row.comment : null,
         scorerId: typeof row.scorerId === "number" ? row.scorerId : null,
         scoringOwnerType: typeof row.scoringOwnerType === "string" ? row.scoringOwnerType : null,
         ratings: asRatings(row.ratings ?? row.scoreItems),
         at: typeof row.overriddenAt === "string" ? row.overriddenAt : typeof row.updatedAt === "string" ? row.updatedAt : null,
         overriddenById: typeof row.overriddenById === "number" ? row.overriddenById : null,
         overrideReason: typeof row.overrideReason === "string" ? row.overrideReason : null,
         after: after ? {
            averagePercent: typeof after.averagePercent === "number" ? after.averagePercent : 0,
            comment: typeof after.comment === "string" ? after.comment : null,
            ratings: asRatings(after.ratings),
         } : undefined,
         rejectionNote: typeof row.rejectionNote === "string" ? row.rejectionNote : null,
      }];
   });
}

export interface RatingChange {
   templateItemId: number | null;
   kpiText: string;
   before: string;
   after: string;
}

export function diffRatings(before: RevisionRating[], after: RevisionRating[]): RatingChange[] {
   const afterByKey = new Map(after.map((row) => [row.templateItemId ?? row.kpiText, row]));
   return before.flatMap((row) => {
      const next = afterByKey.get(row.templateItemId ?? row.kpiText);
      return next && next.rating !== row.rating
         ? [{ templateItemId: row.templateItemId, kpiText: row.kpiText, before: row.rating, after: next.rating }]
         : [];
   });
}

export const MIN_OVERRIDE_REASON_LENGTH = 10;

export function validateOverrideReason(reason: string | null | undefined): string {
   const trimmed = (reason ?? "").trim();
   if (trimmed.length < MIN_OVERRIDE_REASON_LENGTH) {
      throw new Error(`A reason of at least ${MIN_OVERRIDE_REASON_LENGTH} characters is required for a Management override.`);
   }
   if (trimmed.length > 2000) throw new Error("The override reason is too long (2000 characters maximum).");
   return trimmed;
}
