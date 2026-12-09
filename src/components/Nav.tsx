import { SCORING_ENABLED, isScoringPath, SCORING_NOTIFICATION_EVENTS } from "@/lib/features";
import type { ReactNode } from "react";
import { getCurrentUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logoutAction } from "@/app/actions";
import { ADMIN_TABS } from "@/lib/adminNav";
import SidebarShell, { type SidebarGroup } from "@/components/SidebarShell";
import { accountLabel } from "@/lib/accountLabel";
import { visibleWorkspaceTabs, type WorkspaceTabKey } from "@/lib/resourceWorkspace";

const ADMIN_ICONS: Record<string, string> = {
   "/admin/users": "team",
   "/admin/hierarchy": "team",
   "/admin/units": "building",
   "/admin/departments": "building",
   "/admin/roles": "sliders",
   "/admin/kpis": "analytics",
   "/admin/admin-roles": "admin",
   "/admin/projects": "project",
   "/admin/resource-demand": "demand",
   "/admin/resource-management": "dashboard",
   "/admin/skills": "skills",
   "/admin/resource-forecast": "forecast",
   "/admin/leave-types": "calendar",
   "/admin/holidays": "calendar",
   "/admin/ai-usage": "analytics",
   "/admin/project-readiness": "approvals",
   "/admin/settings": "cog",
   "/admin/audit-log": "clock",
};

const WORKSPACE_ICONS: Record<WorkspaceTabKey, string> = {
   pmo: "dashboard",
   overview: "dashboard",
   cockpit: "building",
   allocation: "allocation",
   timeline: "calendar",
   bench: "bench",
   requests: "requests",
   demand: "demand",
   forecast: "forecast",
   skills: "skills",
};

// Navigation visibility only: the underlying routes and their access checks remain available.
const HIDDEN_SIDEBAR_GROUPS = new Set(["Team", "Performance", "Insights", "Organization"]);

export default async function Nav({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) return <>{children}</>;

   const isTopOfHierarchy = user.role?.isTopOfHierarchy ?? false;

   const [directReportsResult, approvalsResult, concernsResult, notificationsResult, unreadResult, leaveApprovalsResult, headedDepartmentsResult, ledProjectsResult] =
     await Promise.allSettled([
       prisma.user.count({ where: { reportsToId: user.id, isActive: true } }),
       prisma.weeklyScore.count({ where: { currentApproverId: user.id, status: "PENDING" } }),
       isTopOfHierarchy
         ? prisma.concern.count({ where: { status: "OPEN" } })
         : prisma.concern.count({ where: { status: "OPEN", raisedBy: { reportsToId: user.id } } }),
       prisma.notification.findMany({
         where: { userId: user.id, ...(!SCORING_ENABLED ? { eventKey: { notIn: SCORING_NOTIFICATION_EVENTS } } : {}) },
         orderBy: { createdAt: "desc" },
         take: 10,
       }),
       prisma.notification.count({ where: { userId: user.id, readAt: null, ...(!SCORING_ENABLED ? { eventKey: { notIn: SCORING_NOTIFICATION_EVENTS } } : {}) } }),
       prisma.leaveRequest.count({ where: { approverId: user.id, status: "PENDING" } }),
       prisma.department.count({ where: { hodId: user.id, active: true } }),
       prisma.project.count({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] }, OR: [{ developmentManagerUserId: user.id }, { projectManagerUserId: user.id }, { deliveryManagerUserId: user.id }, { hopUserId: user.id }, { teams: { some: { active: true, teamLeadUserId: user.id } } }] } }),
     ]);
   const directReportCount = directReportsResult.status === "fulfilled" ? directReportsResult.value : null;
   const pendingApprovalCount = approvalsResult.status === "fulfilled" ? approvalsResult.value : null;
   const concernsNeedingAttention = concernsResult.status === "fulfilled" ? concernsResult.value : null;
   const notifications = notificationsResult.status === "fulfilled" ? notificationsResult.value : [];
   const unreadNotificationCount = unreadResult.status === "fulfilled" ? unreadResult.value : 0;
   const pendingLeaveApprovals = leaveApprovalsResult.status === "fulfilled" ? leaveApprovalsResult.value : 0;
   const notificationUnavailable = notificationsResult.status === "rejected" || unreadResult.status === "rejected";
  const imageUrl = user.profileImageMimeType ? `/profile/image/${user.id}` : undefined;

  const hasTeamDashboard = isSuperAdmin(user) || isTopOfHierarchy || directReportCount === null || directReportCount > 0;

  const groups: SidebarGroup[] = [];
  const canViewResources = hasCapability(user, "canViewResources");
  const canCreateRequest = hasCapability(user, "canCreateRequest");
  const adminTabs = ADMIN_TABS.filter((tab) => tab.capabilities.some((c) => hasCapability(user, c)));
  const toItem = (tab: (typeof ADMIN_TABS)[number]) => ({ href: tab.href, label: tab.label, icon: ADMIN_ICONS[tab.href] ?? "admin" });
  // Resource-planning pages live under "Resources"; everything else stays under "Administration".
  const RESOURCE_TAB_HREFS = ["/admin/resource-management", "/admin/resource-demand", "/admin/resource-forecast", "/admin/skills"];

  groups.push({ label: "Home", icon: "dashboard", items: [
    { href: "/home", label: "Home", icon: "dashboard" },
    { href: "/project-glimpse", label: "Project Glimpse", icon: "calendar" },
    { href: "/attention", label: "Attention", icon: "bell" },
  ] });

  const myWork: SidebarGroup["items"] = [
    { href: "/resources/my-projects", label: "My projects", icon: "project" },
    { href: `/resources/${user.id}`, label: "My allocation", icon: "allocation" },
    { href: "/me", label: "My scorecard", icon: "scorecard" },
    { href: `/performance/360/${user.id}`, label: "My Performance", icon: "scorecard" },
    { href: "/leave", label: "My Leave", icon: "calendar" },
    { href: "/servicedesk", label: "IT Service Desk", icon: "support" },
  ];
  const headsDepartment = headedDepartmentsResult.status === "fulfilled" && headedDepartmentsResult.value > 0;
  if (headsDepartment || (directReportCount ?? 0) > 0 || (ledProjectsResult.status === "fulfilled" && ledProjectsResult.value > 0)) myWork.unshift({ href: "/resources/my-team", label: "My team", icon: "team" });
  if (headsDepartment || (directReportCount ?? 0) > 0 || pendingLeaveApprovals > 0 || hasCapability(user, "canManageLeaveTypes")) {
    myWork.push({ href: "/leave/approvals", label: "Leave Approvals", icon: "approvals", badge: pendingLeaveApprovals || undefined });
  }
  if ((pendingApprovalCount ?? 0) > 0) myWork.push({ href: "/approvals", label: "Reviews & approvals", icon: "approvals", badge: pendingApprovalCount ?? undefined });
  groups.push({ label: "My Work", icon: "project", items: myWork });

  const team: SidebarGroup["items"] = [];
  if (pendingLeaveApprovals > 0) team.push({ href: "/leave/approvals", label: "Leave Approvals", icon: "approvals", badge: pendingLeaveApprovals });
  team.push({ href: "/leave/team", label: "Team leave", icon: "calendar" });
  // F2: scoring work follows scoring ownership (Team Lead / Head of Delivery), not just direct reports.
  if (hasCapability(user, "canViewPerformanceDetail") || directReportCount === null || directReportCount > 0) team.push({ href: "/team", label: "My scoring work", icon: "team" });
  if (pendingApprovalCount === null || pendingApprovalCount > 0 || hasCapability(user, "canManagePerformance")) {
    team.push({ href: "/approvals", label: "Reviews & approvals", icon: "approvals", badge: pendingApprovalCount ?? undefined });
  }
  if (canViewResources || canCreateRequest) team.push({ href: "/team/360", label: "Team Lead 360", icon: "team" });
  groups.push({ label: "Team", icon: "team", items: team });

  const workspaceTabs = visibleWorkspaceTabs((capability) => hasCapability(user, capability));
  if (workspaceTabs.length > 0) {
    groups.push({
      label: "Resources",
      icon: "allocation",
      items: workspaceTabs.map((tab) => ({ href: tab.href, label: tab.label, icon: WORKSPACE_ICONS[tab.key], exact: tab.key === "allocation", carry: tab.filters ? (tab.departments ? ["department"] : []) : undefined })),
    });
  }

  const performanceItems: SidebarGroup["items"] = [];
  if (hasTeamDashboard) performanceItems.push({ href: "/dashboard", label: "Dashboard", icon: "dashboard" });
  performanceItems.push({ href: "/reports", label: "Reports", icon: "reports" });
  if (hasCapability(user, "canManagePerformance")) performanceItems.push({ href: "/performance/scores", label: "All scores", icon: "reports" });
  if (hasCapability(user, "canManagePerformance")) performanceItems.push({ href: "/performance/calibration", label: "Calibration", icon: "analytics" });
  groups.push({ label: "Performance", icon: "scorecard", items: performanceItems });

  const insightItems: SidebarGroup["items"] = [];
  if (hasCapability(user, "canManagePerformance") && (hasCapability(user, "canViewForecast") || hasCapability(user, "canViewCapacity"))) insightItems.push({ href: "/admin/management-360", label: "Management 360", icon: "dashboard" });
  if (isSuperAdmin(user) || hasCapability(user, "canViewPerformanceSummary")) insightItems.push({ href: "/analytics", label: "Analytics", icon: "analytics" });
  if (hasCapability(user, "canViewPerformanceSummary") && (hasCapability(user, "canViewResources") || hasCapability(user, "canViewForecast"))) insightItems.push({ href: "/analytics/workforce-performance", label: "Workforce Analytics", icon: "analytics" });
  if (insightItems.length > 0) groups.push({ label: "Insights", icon: "analytics", items: insightItems });

  const orgItems: SidebarGroup["items"] = [{ href: "/comments", label: "Announcements", icon: "announcements" }];
  if (user.role) {
    orgItems.push({
      href: "/concerns",
      label: "Score requests",
      icon: "requests",
      badge: concernsNeedingAttention !== null && concernsNeedingAttention > 0 ? concernsNeedingAttention : undefined,
    });
  }
  groups.push({ label: "Organization", icon: "announcements", items: orgItems });

  const administration = adminTabs.filter((tab) => !RESOURCE_TAB_HREFS.includes(tab.href));
  if (administration.length > 0) groups.push({ label: "Administration", icon: "cog", items: administration.map(toItem) });

  return (
    <SidebarShell
      groups={groups.filter((group) => !HIDDEN_SIDEBAR_GROUPS.has(group.label)).map(group => ({ ...group, items: group.items.filter(item => SCORING_ENABLED || !isScoringPath(item.href)) })).filter(group => group.items.length > 0)}
      fullName={user.fullName}
      roleLabel={accountLabel(user)}
      imageUrl={imageUrl}
      notifications={notifications}
      unreadCount={unreadNotificationCount}
      notificationUnavailable={notificationUnavailable}
      logoutAction={logoutAction}
    >
      {children}
    </SidebarShell>
  );
}
