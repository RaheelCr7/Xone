/**
 * Who needs a project? Only people in the Project Delivery unit are expected to be on a project.
 * Everyone else (Shared Services, Sales, Managed Services, Management, ...) is never "on the bench"
 * or "not on a project" just because they have no assignment. They can still be assigned to projects.
 */
export const PROJECT_REQUIRED_UNITS: readonly string[] = ["Project Delivery"];

/**
 * `unitName` is the name of the unit the person's department belongs to.
 * A person whose unit is unknown (no department or no unit) keeps the old behaviour: they need a project.
 */
export function requiresProject(unitName: string | null | undefined): boolean {
  if (!unitName) return true;
  return PROJECT_REQUIRED_UNITS.includes(unitName);
}
