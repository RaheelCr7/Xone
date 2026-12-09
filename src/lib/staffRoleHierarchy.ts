/** Business hierarchy positions are independent of security capabilities and named employee reporting lines. */
export const PROJECT_DELIVERY_ROLES = [
   "Chief Delivery Officer",
   "Head of Delivery",
   "Development Manager",
   "Senior Software Engineer",
   "Junior Software Engineer",
] as const;

export function sortStaffRoles<T extends { name: string; departmentId: number | null; hierarchyOrder?: number | null }>(roles: T[]): T[] {
   return [...roles].sort((a, b) => (a.departmentId ?? Number.MAX_SAFE_INTEGER) - (b.departmentId ?? Number.MAX_SAFE_INTEGER)
      || (a.hierarchyOrder ?? Number.MAX_SAFE_INTEGER) - (b.hierarchyOrder ?? Number.MAX_SAFE_INTEGER)
      || a.name.localeCompare(b.name));
}

export function parseHierarchyOrder(raw: FormDataEntryValue | null): number | null {
   if (raw === null || raw === "") return null;
   const number = Number(raw);
   if (!Number.isInteger(number) || number < 1 || number > 100) throw new Error("Hierarchy position must be a whole number between 1 and 100.");
   return number;
}
