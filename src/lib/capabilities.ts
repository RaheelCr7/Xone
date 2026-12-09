export const CAPABILITY_KEYS = [
  "canManageUsers",
  "canViewEmployeeProfiles",
  "canSuspendUsers",
  "canResetPasswords",
  "canManageAdminRoles",
  "canManageStaffRoles",
  "canManageDepartments",
  "canViewDepartments",
  "canViewAllDepartments",
  "canManageSettings",
  "canViewAuditLog",
  "canViewProjects",
  "canCreateProjects",
  "canEditProjects",
  "canManageProjectTeams",
  "canViewResources",
  "canViewAllResources",
  "canAssignResources",
  "canEditAssignment",
  "canScheduleRelease",
  "canViewBench",
  "canCreateRequest",
  "canViewAllRequests",
  "canManageRequests",
  "canProposeCandidates",
  "canManageSkills",
  "canManageResourceSkills",
  "canViewSkillsMatrix",
  "canViewForecast",
  "canViewCapacity",
  "canViewDemandAnalytics",
  "canViewUtilization",
  "canViewAllLeave",
  "canManageLeaveTypes",
  "canManageLeave",
  "canUseAI",
  "canUseAIResourceQuery",
  "canUseAIProjectQuery",
  "canUseAIDemandQuery",
  "canUseAIForecastQuery",
  "canViewPerformanceSummary",
  "canViewPerformanceDetail",
  "canViewPerformanceHistory",
  "canExportPerformance",
  "canManagePerformance",
  "canUseAIPerformanceQuery",
  "canWorkTickets",
  "canViewAllTickets",
  "canManageServiceDesk",
  "canManageWorkflows",
  "canViewDeskReports"
] as const;
export type AdminCapability = typeof CAPABILITY_KEYS[number];

/**
 * Capabilities that only matter inside the separate IT Service Desk app. They are stored on AdminRole like the others,
 * but holding one of them alone does not make somebody an administrator of this app.
 */
export const DESK_CAPABILITIES: readonly AdminCapability[] = [
  "canWorkTickets",
  "canViewAllTickets",
  "canManageServiceDesk",
  "canManageWorkflows",
  "canViewDeskReports",
];

/** Holding any of these makes somebody an administrator of this app (and lets them into /admin). */
export const APP_ADMIN_CAPABILITIES: readonly AdminCapability[] = CAPABILITY_KEYS.filter((key) => !DESK_CAPABILITIES.includes(key));
