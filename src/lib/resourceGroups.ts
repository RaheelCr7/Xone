// Pure grouping of people for the Allocation Board tabs. Derived from department / role names
// because there is no stored "team" concept for PMO / PMA.

export type ResourceGroup = "DEVELOPMENT" | "PMO_PMA" | "OTHERS";

export const RESOURCE_GROUPS: { key: ResourceGroup; label: string; hint: string }[] = [
   { key: "DEVELOPMENT", label: "Development", hint: "Project Delivery team" },
   { key: "PMO_PMA", label: "PMO & PMA", hint: "Project management, PMO and programme office" },
   { key: "OTHERS", label: "Others", hint: "Everyone else (management, business, QA, design, infrastructure)" },
];

export const DEFAULT_RESOURCE_GROUP: ResourceGroup = "DEVELOPMENT";

export function parseResourceGroup(value: string | undefined | null): ResourceGroup {
   return RESOURCE_GROUPS.some((g) => g.key === value) ? (value as ResourceGroup) : DEFAULT_RESOURCE_GROUP;
}

export function resourceGroupFor(person: { departmentName: string | null; roleName: string | null }): ResourceGroup {
   const department = (person.departmentName ?? "").trim().toLowerCase();
   const role = (person.roleName ?? "").trim().toLowerCase();
   if (department === "project management" || role.includes("pmo") || role.includes("pma")) return "PMO_PMA";
   if (department === "project delivery") return "DEVELOPMENT";
   return "OTHERS";
}
