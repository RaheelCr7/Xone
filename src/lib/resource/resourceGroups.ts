// Pure grouping of people for the Allocation Board tabs. Derived from department / role names
// because there is no stored "team" concept for PMO / PMA.

export type ResourceGroup = "DEVELOPMENT" | "PMO_PMA" | "BA" | "QA" | "OTHERS";

export const RESOURCE_GROUPS: { key: ResourceGroup; label: string; hint: string }[] = [
   { key: "DEVELOPMENT", label: "Development", hint: "Project Delivery team" },
   { key: "PMO_PMA", label: "PMO", hint: "Project management, PMO and programme office" },
   { key: "BA", label: "BA", hint: "Business analysts" },
   { key: "QA", label: "QA", hint: "Quality assurance and testing" },
   { key: "OTHERS", label: "Others", hint: "Other departments" },
];

const DEFAULT_RESOURCE_GROUP: ResourceGroup = "DEVELOPMENT";

export function parseResourceGroup(value: string | undefined | null): ResourceGroup {
   return RESOURCE_GROUPS.some((g) => g.key === value) ? (value as ResourceGroup) : DEFAULT_RESOURCE_GROUP;
}

export function resourceGroupFor(person: { departmentName: string | null; roleName: string | null }): ResourceGroup {
   const department = (person.departmentName ?? "").trim().toLowerCase();
   const role = (person.roleName ?? "").trim().toLowerCase();
   // Specialisms take precedence over the broad Project Delivery department.
   if (/\b(qa|sqa|quality assurance|quality control|test engineer|testing)\b/.test(role) || /\b(qa|quality assurance|quality control)\b/.test(department)) return "QA";
   if (/\b(ba|business analyst|business analysis)\b/.test(role) || /\b(business analysis|business analysts)\b/.test(department)) return "BA";
   if (/\b(project manager|project coordinator|program management|programme management|head of projects)\b/.test(role)) return "PMO_PMA";
   if (department === "project management" || role.includes("pmo") || role.includes("pma")) return "PMO_PMA";
   if (department === "project delivery") return "DEVELOPMENT";
   return "OTHERS";
}
