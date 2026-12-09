/** The employee's employee role; project responsibilities never replace this label. */
export function employeeRole(person: { role?: { name: string } | null; jobTitle?: string | null } | null | undefined): string {
   return person?.role?.name?.trim() || person?.jobTitle?.trim() || "Role not set";
}
