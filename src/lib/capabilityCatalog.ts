import { SCORING_ENABLED, isScoringCapability } from "@/lib/features";
import { CAPABILITY_KEYS, type AdminCapability } from "@/lib/capabilities";

interface CapabilityInfo {
   key: AdminCapability;
   label: string;
   description: string;
}

export interface CapabilityArea {
   key: string;
   title: string;
   items: CapabilityInfo[];
}

const c = (key: AdminCapability, label: string, description: string): CapabilityInfo => ({ key, label, description });

// Every key in CAPABILITY_KEYS must appear in exactly one area (enforced by capabilityCatalog.test.ts).
export const CAPABILITY_AREAS: CapabilityArea[] = [
   {
      key: "people",
      title: "People and access",
      items: [
         c("canManageUsers", "Manage employees", "Create employees, edit their details and reporting line"),
         c("canViewEmployeeProfiles", "View employee profiles", "Read contact and employment details within resource visibility, without editing. Employee managers already have profile access"),
         c("canSuspendUsers", "Suspend users", "Block someone from signing in, and restore them"),
         c("canResetPasswords", "Reset passwords", "Set a new temporary password for someone"),
         c("canManageAdminRoles", "Manage permission roles", "Create permission sets, assign employees and manage role permissions across departments"),
         c("canManageStaffRoles", "Manage employee roles and permissions", "Create and edit employee roles, assign permissions, and reassign employees before removing a role"),
         c("canViewDepartments", "View own department", "See people and projects in their own department"),
         c("canViewAllDepartments", "View all departments", "See people and projects across every department"),
         c("canManageDepartments", "Manage departments", "Add, rename and remove departments"),
         c("canManageSettings", "Manage settings", "Manage portal settings and email notifications"),
         c("canViewAuditLog", "View audit log", "See who changed what, and when"),
      ],
   },
   {
      key: "projects",
      title: "Projects",
      items: [
         c("canViewProjects", "View projects", "Open the projects list and project pages"),
         c("canCreateProjects", "Create projects", "Start a new project"),
         c("canEditProjects", "Edit projects", "Change dates, status, client and leadership"),
         c("canManageProjectTeams", "Manage project teams", "Add team leads and move people between them"),
      ],
   },
   {
      key: "resources",
      title: "Resources",
      items: [
         c("canViewResources", "View resources", "See resources and leaders on their assigned projects"),
         c("canViewAllResources", "View all resources", "See every active resource across departments, subject to explicit employee project restrictions"),
         c("canAssignResources", "Assign resources", "Put people on projects"),
         c("canEditAssignment", "Edit assignments", "Change allocation, dates and team lead"),
         c("canScheduleRelease", "Schedule releases", "Plan when someone leaves a project"),
         c("canViewBench", "View the bench", "See people with spare capacity"),
      ],
   },
   {
      key: "requests",
      title: "Resource requests",
      items: [
         c("canCreateRequest", "Create requests", "Ask for people for a project"),
         c("canViewAllRequests", "View all requests", "See requests from every project"),
         c("canManageRequests", "Manage requests", "Approve, reject and fulfil requests"),
         c("canProposeCandidates", "Propose candidates", "Suggest people for an open request"),
      ],
   },
   {
      key: "skills",
      title: "Skills",
      items: [
         c("canManageSkills", "Manage skills", "Add and edit the skills catalogue"),
         c("canManageResourceSkills", "Edit people's skills", "Set skills and levels on a person"),
         c("canViewSkillsMatrix", "View skills matrix", "See who has which skill"),
      ],
   },
   {
      key: "planning",
      title: "Planning and analytics",
      items: [
         c("canViewForecast", "View forecast", "See upcoming demand against supply"),
         c("canViewCapacity", "View capacity", "See free capacity by week"),
         c("canViewDemandAnalytics", "View demand analytics", "See requests by skill and project"),
         c("canViewUtilization", "View utilisation", "See how busy people are"),
      ],
   },
   {
      key: "leave",
      title: "Leave",
      items: [
         c("canViewAllLeave", "View all leave", "See everyone's leave"),
         c("canManageLeaveTypes", "Manage leave types", "Add and edit leave types"),
         c("canManageLeave", "Record leave for others", "Put someone on leave as already approved, including long leave such as maternity, and cancel it. Limited to people within their leave visibility"),
      ],
   },
   {
      key: "ai",
      title: "AI assistant",
      items: [
         c("canUseAI", "Use the AI assistant", "Turn the assistant on for this role"),
         c("canUseAIResourceQuery", "Ask about resources", "Questions about people and allocation"),
         c("canUseAIProjectQuery", "Ask about projects", "Questions about projects and teams"),
         c("canUseAIDemandQuery", "Ask about demand", "Questions about open requests"),
         c("canUseAIForecastQuery", "Ask about forecast", "Questions about future capacity"),
      ],
   },
   {
      key: "performance",
      title: "Performance and KPIs",
      items: [
         c("canViewPerformanceSummary", "View score summary", "See scores at a glance"),
         c("canViewPerformanceDetail", "View score detail", "Open weekly reviews and comments"),
         c("canViewPerformanceHistory", "View score history", "See past months and trends"),
         c("canExportPerformance", "Export performance", "Download reports as CSV"),
         c("canManagePerformance", "Manage performance", "Edit scoring across the company"),
         c("canUseAIPerformanceQuery", "Ask about performance", "AI questions about scores"),
      ],
   },
   {
      key: "servicedesk",
      title: "IT Service Desk",
      items: [
         c("canWorkTickets", "Work tickets", "See and work tickets in their queues in the IT Service Desk"),
         c("canViewAllTickets", "View all tickets", "See every ticket in the service desk, not just their own queues"),
         c("canManageServiceDesk", "Manage the service desk", "Queues, categories, catalog, SLA targets and desk settings"),
         c("canManageWorkflows", "Manage workflows", "Edit and publish ticket workflows and approval steps"),
         c("canViewDeskReports", "View service desk reports", "Volume, SLA and backlog reports for the service desk"),
      ],
   },
];

export const CAPABILITY_LABELS: Record<AdminCapability, string> = Object.fromEntries(
   CAPABILITY_AREAS.flatMap((area) => area.items.map((item) => [item.key, item.label])),
) as Record<AdminCapability, string>;

export const TOTAL_CAPABILITIES = CAPABILITY_KEYS.length;

export interface RoleChange {
   key: AdminCapability;
   added: boolean;
}

export function diffCapabilities(saved: ReadonlySet<AdminCapability>, draft: ReadonlySet<AdminCapability>): RoleChange[] {
   const changes: RoleChange[] = [];
   for (const key of CAPABILITY_KEYS) {
      if (draft.has(key) !== saved.has(key)) changes.push({ key, added: draft.has(key) });
   }
   return changes;
}

export type AreaLevel = "none" | "some" | "all";

/** How much of an area a set of permissions covers: none, some, or all of its switches. */
export function areaCoverage(area: CapabilityArea, enabled: ReadonlySet<AdminCapability>): { on: number; total: number; level: AreaLevel } {
   const total = area.items.length;
   const on = area.items.filter((item) => enabled.has(item.key)).length;
   return { on, total, level: on === 0 ? "none" : on === total ? "all" : "some" };
}

/** Plain-English list of what an admin role allows, grouped by area; empty areas are dropped. */
export function describeCapabilities(role: Partial<Record<AdminCapability, boolean>> | null | undefined): { title: string; items: string[] }[] {
   if (!role) return [];
   return CAPABILITY_AREAS.map((area) => ({ title: area.title, items: area.items.filter((item) => item.key !== "canManageAdminRoles" && (SCORING_ENABLED || !isScoringCapability(item.key)) && role[item.key] === true).map((item) => item.label) })).filter((area) => area.items.length > 0);
}
