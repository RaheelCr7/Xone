/**
 * Reporting-authority resolver — pure decision logic, no Prisma/I/O. Mirrors the shape of
 * src/lib/performance/scoringOwnershipCore.ts and src/lib/projectAccessRules.ts: callers gather
 * raw signals (src/lib/reporting/authority.ts) and this module only decides.
 *
 * Three kinds of reporting are deliberately kept separate (never collapsed into one concept):
 *   ORGANIZATIONAL — the plain org manager, User.reportsToId. Not resolved here; it's already a
 *                     direct field and this module has nothing to add to it.
 *   FUNCTIONAL     — a person's home Department's HOD. Always available (or NO_FUNCTIONAL_AUTHORITY
 *                     if the department has none), independent of any project.
 *   PROJECT        — for Development- or PMO-kind departments only: Team Lead/Development Manager,
 *                     or Project Manager/HOP, on a *specific* project, falling back to the
 *                     Department HOD when a level is missing.
 */

export type AuthorityType = "ORGANIZATIONAL" | "FUNCTIONAL" | "PROJECT";
export type AuthorityLevel = "TEAM_LEAD" | "DEVELOPMENT_MANAGER" | "PROJECT_MANAGER" | "HOP" | "DEPARTMENT_HOD";

export interface ReportingAuthorityResult {
  authorityUserId: number;
  authorityType: AuthorityType;
  authorityLevel: AuthorityLevel;
  fallbackDepth: number;
  departmentId?: number;
}

export type ReportingAuthorityErrorCode = "NO_REPORTING_AUTHORITY" | "NO_FUNCTIONAL_AUTHORITY";
export interface ReportingAuthorityError {
  error: ReportingAuthorityErrorCode;
}

export type ReportingAuthorityOutcome = ReportingAuthorityResult | ReportingAuthorityError;

export function isReportingAuthorityError(outcome: ReportingAuthorityOutcome): outcome is ReportingAuthorityError {
  return "error" in outcome;
}

/** One rung of an authority chain, in walk order (nearest first). */
export interface AuthorityCandidate {
  level: AuthorityLevel;
  type: Exclude<AuthorityType, "ORGANIZATIONAL">;
  /** null = nobody currently holds this position. */
  userId: number | null;
  isActive: boolean;
  /** Present only for a DEPARTMENT_HOD rung. */
  departmentId?: number;
}

/**
 * Walks the chain, returns the first active occupant. A chain that contains any PROJECT rung
 * fails as NO_REPORTING_AUTHORITY if exhausted (sections 14/16); a chain that is purely
 * FUNCTIONAL (a shared function's single Department-HOD rung) fails as NO_FUNCTIONAL_AUTHORITY
 * (section 17) — it must never silently borrow another department's HOD.
 */
export function resolveAuthorityChain(chain: AuthorityCandidate[]): ReportingAuthorityOutcome {
  for (let depth = 0; depth < chain.length; depth++) {
    const rung = chain[depth];
    if (rung.userId !== null && rung.isActive) {
      return {
        authorityUserId: rung.userId,
        authorityType: rung.type,
        authorityLevel: rung.level,
        fallbackDepth: depth,
        ...(rung.departmentId !== undefined ? { departmentId: rung.departmentId } : {}),
      };
    }
  }
  const hasProjectRung = chain.some((rung) => rung.type === "PROJECT");
  return { error: hasProjectRung ? "NO_REPORTING_AUTHORITY" : "NO_FUNCTIONAL_AUTHORITY" };
}

/** A single link in the read-only hierarchy list (src/lib/reporting/authority.ts's richer contract). */
export interface HierarchyRung {
  level: AuthorityLevel;
  userId: number | null;
}

export function chainToHierarchy(chain: AuthorityCandidate[]): HierarchyRung[] {
  return chain.map((rung) => ({ level: rung.level, userId: rung.userId }));
}

/**
 * Section 35-36's READY | READY_WITH_GAPS | BLOCKED, but scoped ENTIRELY to whether a reporting
 * authority resolves -- this has no relationship to F4's project operational readiness
 * (src/lib/project/readinessCore.ts), which gates F2 scoring eligibility and has no such fallback
 * (a missing responsible Team Lead there is never covered by the Development Manager; it requires
 * an explicit admin backfill). Conflating the two would silently soften a real F2-scoring release
 * blocker into a "gap" -- exactly what the spec's F2 non-interference constraint forbids.
 * READY: the nearest rung resolved with no fallback. READY_WITH_GAPS: some rung above it had to
 * stand in, but a valid authority was still found. BLOCKED: the whole chain is exhausted.
 */
export type ReportingReadinessState = "READY" | "READY_WITH_GAPS" | "BLOCKED";

export function reportingReadinessFromOutcome(outcome: ReportingAuthorityOutcome): ReportingReadinessState {
  if (isReportingAuthorityError(outcome)) return "BLOCKED";
  return outcome.fallbackDepth === 0 ? "READY" : "READY_WITH_GAPS";
}
