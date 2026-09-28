/**
 * Pure resolver for project-scoped access. No Prisma, no I/O — callers gather the inputs
 * (from `src/lib/projectScope.ts`) and this decides the resulting project-id scope.
 *   null       = unrestricted (see every project)
 *   number[]   = restricted to exactly these project ids (may be empty)
 */
export interface ProjectScopeInput {
  isSuperAdmin: boolean;
  /** Does this viewer's capability normally grant org-wide visibility (e.g. canViewAllResources)? */
  hasOrgWideDefault: boolean;
  /** UserProjectScope rows for this viewer; null = no rows (no override in place). */
  overrideProjectIds: number[] | null;
  /** Projects this viewer leads (DM/Team Lead, and for resource-domain callers, PM) or is assigned to. */
  ledOrAssignedProjectIds: number[];
}

export function resolveProjectScope(input: ProjectScopeInput): number[] | null {
  if (input.isSuperAdmin) return null;
  if (input.hasOrgWideDefault) return input.overrideProjectIds;
  return input.ledOrAssignedProjectIds;
}
