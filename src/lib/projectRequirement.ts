/** Development departments need project assignments; shared and PMO departments do not.
 * Unclassified departments use legacy names when known, otherwise resources need an assignment.
 */
export function requiresProject(departmentName: string | null | undefined, kind?: string | null): boolean {
  if (kind) return kind === "DEVELOPMENT";
  return !["Shared Services", "Sales", "Managed Services", "Management", "Quality & Infrastructure", "Business Development", "Service Operations", "Project Management"].includes(departmentName ?? "");
}
