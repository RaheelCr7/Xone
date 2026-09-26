import type { AdminCapability } from "@/lib/auth";

export const ADMIN_TABS: { href: string; label: string; capabilities: AdminCapability[] }[] = [
   {
      href: "/admin/users",
      label: "Users & hierarchy",
      capabilities: ["canManageUsers", "canSuspendUsers", "canResetPasswords", "canManageAdminRoles"],
   },
   { href: "/admin/departments", label: "Departments", capabilities: ["canManageDepartments"] },
   { href: "/admin/roles", label: "Staff Roles & KPIs", capabilities: ["canManageStaffRoles"] },
   { href: "/admin/admin-roles", label: "Admin Roles", capabilities: ["canManageAdminRoles"] },
   {
      href: "/admin/projects",
      label: "Projects",
      capabilities: ["canViewProjects", "canCreateProjects", "canEditProjects", "canManageProjectTeams"],
   },
   {
      href: "/admin/project-readiness",
      label: "Project readiness",
      capabilities: ["canViewProjects", "canEditAssignment", "canManagePerformance"],
   },
   {
      href: "/admin/resource-demand",
      label: "Resource Demand",
      capabilities: ["canViewAllRequests", "canManageRequests"],
   },
   { href: "/admin/resource-management", label: "Resource Overview", capabilities: ["canViewAllResources", "canViewForecast"] },
   {
      href: "/admin/skills",
      label: "Skills",
      capabilities: ["canManageSkills", "canViewSkillsMatrix"],
   },
   {
      href: "/admin/resource-forecast",
      label: "Forecast",
      capabilities: ["canViewForecast", "canViewCapacity", "canViewDemandAnalytics"],
   },
   { href: "/admin/leave-types", label: "Leave types", capabilities: ["canManageLeaveTypes"] },
   { href: "/admin/holidays", label: "Holidays", capabilities: ["canManageLeaveTypes"] },
   { href: "/admin/settings", label: "Settings", capabilities: ["canManageSettings"] },
   { href: "/admin/audit-log", label: "Audit log", capabilities: ["canViewAuditLog"] },
   { href: "/admin/ai-usage", label: "AI usage", capabilities: ["canViewAuditLog"] },
];
