import type { AdminCapability } from "@/lib/capabilities";

export const CAPABILITY_GROUPS: { title: string; items: Partial<Record<AdminCapability, string>> }[] = [
  {
    title: "People & access",
    items: {
      canManageUsers: "Add, edit and remove people",
      canSuspendUsers: "Suspend and unsuspend accounts",
      canResetPasswords: "Reset passwords",
      canManageAdminRoles: "Give and change admin access",
      canManageStaffRoles: "Manage levels and KPIs; see people's level",
      canManageDepartments: "Manage departments",
      canManageSettings: "Change scoring, notification and reminder settings",
      canViewAuditLog: "Read the audit log",
    },
  },
  {
    title: "Projects & resources",
    items: {
      canViewProjects: "See projects",
      canCreateProjects: "Create projects",
      canEditProjects: "Edit projects",
      canManageProjectTeams: "Manage project teams and team leads",
      canViewResources: "See the allocation board for their team",
      canViewAllResources: "See everyone's allocations",
      canAssignResources: "Assign people to projects",
      canEditAssignment: "Edit existing assignments",
      canScheduleRelease: "Schedule and cancel releases",
      canViewBench: "See the bench",
      canCreateRequest: "Raise resource requests",
      canViewAllRequests: "See all resource requests",
      canManageRequests: "Approve or reject requests",
      canProposeCandidates: "Propose people for requests",
      canManageSkills: "Manage the skill catalogue",
      canManageResourceSkills: "Edit people's skills",
      canViewSkillsMatrix: "See the skills matrix",
    },
  },
  {
    title: "Insights & leave",
    items: {
      canViewForecast: "See the resource forecast",
      canViewCapacity: "See capacity",
      canViewDemandAnalytics: "See demand analytics",
      canViewUtilization: "See utilization",
      canViewAllLeave: "See everyone's leave dates (never the reason)",
      canManageLeaveTypes: "Configure leave types",
    },
  },
  {
    title: "Performance",
    items: {
      canViewPerformanceSummary: "See performance summaries",
      canViewPerformanceDetail: "See performance detail",
      canViewPerformanceHistory: "See performance history",
      canExportPerformance: "Export performance data",
      canManagePerformance: "Manage performance for everyone",
    },
  },
  {
    title: "AI assistant",
    items: {
      canUseAI: "Use the XOne assistant",
      canUseAIResourceQuery: "Ask about resources",
      canUseAIProjectQuery: "Ask about projects",
      canUseAIDemandQuery: "Ask about demand",
      canUseAIForecastQuery: "Ask about forecasts",
      canUseAIPerformanceQuery: "Ask about performance",
    },
  },
  {
    title: "IT Service Desk",
    items: {
      canWorkTickets: "Work service desk tickets",
      canViewAllTickets: "See every service desk ticket",
      canManageServiceDesk: "Manage the service desk",
      canManageWorkflows: "Manage ticket workflows",
      canViewDeskReports: "See service desk reports",
    },
  },
];

/** Plain-English list of what an admin role allows, grouped; empty groups are dropped. */
export function describeCapabilities(role: Partial<Record<AdminCapability, boolean>> | null | undefined): { title: string; items: string[] }[] {
  if (!role) return [];
  return CAPABILITY_GROUPS.map((group) => ({
    title: group.title,
    items: (Object.entries(group.items) as [AdminCapability, string][]).filter(([key]) => role[key] === true).map(([, label]) => label),
  })).filter((group) => group.items.length > 0);
}
