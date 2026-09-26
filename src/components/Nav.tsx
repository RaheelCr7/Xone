import type { ReactNode } from "react";
import { getCurrentUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logoutAction } from "@/app/actions";
import { ADMIN_TABS } from "@/lib/adminNav";
import { getResourceScope } from "@/lib/authorization";
import SidebarShell, { type SidebarGroup } from "@/components/SidebarShell";

const ADMIN_ICONS: Record<string, string> = {
   "/admin/users": "team",
   "/admin/departments": "building",
   "/admin/roles": "sliders",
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

export default async function Nav({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) return <>{children}</>;

   const isTopOfHierarchy = user.role?.isTopOfHierarchy ?? false;
   // eslint-disable-next-line react-hooks/purity
   const now = Date.now();
   const thirtyDaysFromNow = now + 30 * 24 * 60 * 60 * 1000;

   const [directReportsResult, approvalsResult, profileResult, concernsResult, notificationsResult, unreadResult, releasesResult, leaveApprovalsResult] =
     await Promise.allSettled([
       prisma.user.count({ where: { reportsToId: user.id, isActive: true } }),
       prisma.weeklyScore.count({ where: { currentApproverId: user.id, status: "PENDING" } }),
       prisma.user.findUnique({ where: { id: user.id }, select: { profileImageMimeType: true } }),
       isTopOfHierarchy
         ? prisma.concern.count({ where: { status: "OPEN" } })
         : prisma.concern.count({ where: { status: "OPEN", raisedBy: { reportsToId: user.id } } }),
       prisma.notification.findMany({
         where: { userId: user.id },
         orderBy: { createdAt: "desc" },
         take: 10,
       }),
       prisma.notification.count({ where: { userId: user.id, readAt: null } }),
       (async () => {
         // Organization viewers count every release; everyone else only releases inside their own Resource scope.
         const scope = hasCapability(user, "canViewAllResources") || isSuperAdmin(user) ? null : await getResourceScope(user);
         return prisma.projectResourceAssignment.count({
           where: { status: "RELEASE_SCHEDULED", plannedReleaseDate: { gte: new Date(now), lte: new Date(thirtyDaysFromNow) }, ...(scope ? { userId: { in: scope } } : {}) },
         });
       })(),
       prisma.leaveRequest.count({ where: { approverId: user.id, status: "PENDING" } }),
     ]);
   const directReportCount = directReportsResult.status === "fulfilled" ? directReportsResult.value : null;
   const pendingApprovalCount = approvalsResult.status === "fulfilled" ? approvalsResult.value : null;
   const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
   const concernsNeedingAttention = concernsResult.status === "fulfilled" ? concernsResult.value : null;
   const notifications = notificationsResult.status === "fulfilled" ? notificationsResult.value : [];
   const unreadNotificationCount = unreadResult.status === "fulfilled" ? unreadResult.value : 0;
   const upcomingReleaseCount = releasesResult.status === "fulfilled" ? releasesResult.value : null;
   const pendingLeaveApprovals = leaveApprovalsResult.status === "fulfilled" ? leaveApprovalsResult.value : 0;
   const notificationUnavailable = notificationsResult.status === "rejected" || unreadResult.status === "rejected";
  const imageUrl = profile?.profileImageMimeType ? `/profile/image/${user.id}` : undefined;

  const hasTeamDashboard = isSuperAdmin(user) || isTopOfHierarchy || directReportCount === null || directReportCount > 0;

  const groups: SidebarGroup[] = [];
  const canViewResources = hasCapability(user, "canViewResources");
  const canViewBench = hasCapability(user, "canViewBench");
  const canCreateRequest = hasCapability(user, "canCreateRequest");
  const adminTabs = ADMIN_TABS.filter((tab) => tab.capabilities.some((c) => hasCapability(user, c)));
  const toItem = (tab: (typeof ADMIN_TABS)[number]) => ({ href: tab.href, label: tab.label, icon: ADMIN_ICONS[tab.href] ?? "admin" });
  // Resource-planning pages live under "Resources"; everything else stays under "Administration".
  const RESOURCE_TAB_HREFS = ["/admin/resource-management", "/admin/resource-demand", "/admin/resource-forecast", "/admin/skills"];

  groups.push({ label: "Home", items: [
    { href: "/home", label: "Home", icon: "dashboard" },
    { href: "/attention", label: "Attention", icon: "clock" },
  ] });

  const myWork: SidebarGroup["items"] = [
    { href: "/resources/my-projects", label: "My projects", icon: "project" },
    { href: `/resources/${user.id}`, label: "My allocation", icon: "allocation" },
    { href: "/me", label: "My scorecard", icon: "scorecard" },
    { href: `/performance/360/${user.id}`, label: "My Performance", icon: "scorecard" },
    { href: "/leave", label: "My Leave", icon: "calendar" },
  ];
  groups.push({ label: "My Work", items: myWork });

  const team: SidebarGroup["items"] = [];
  if (pendingLeaveApprovals > 0) team.push({ href: "/leave/approvals", label: "Leave Approvals", icon: "approvals", badge: pendingLeaveApprovals });
  team.push({ href: "/leave/team", label: "Team leave", icon: "calendar" });
  // F2: scoring work follows scoring ownership (Team Lead / Head of Delivery), not just direct reports.
  if (hasCapability(user, "canViewPerformanceDetail") || directReportCount === null || directReportCount > 0) team.push({ href: "/team", label: "My scoring work", icon: "team" });
  if (pendingApprovalCount === null || pendingApprovalCount > 0 || hasCapability(user, "canManagePerformance")) {
    team.push({ href: "/approvals", label: "Reviews & approvals", icon: "approvals", badge: pendingApprovalCount ?? undefined });
  }
  if (canViewResources || canCreateRequest) team.push({ href: "/team/360", label: "Team Lead 360", icon: "team" });
  groups.push({ label: "Team", items: team });

  const resourceItems: SidebarGroup["items"] = [];
  adminTabs.filter((tab) => tab.href === "/admin/resource-management").forEach((tab) => resourceItems.push(toItem(tab)));
  if (canViewResources) resourceItems.push({ href: "/resources", label: "Allocation Board", icon: "allocation" });
  if (canViewResources) resourceItems.push({ href: "/resources/timeline", label: "Timeline", icon: "calendar" });
  if (canViewBench) resourceItems.push({ href: "/resources/bench", label: "Bench", icon: "bench" });
  if (canCreateRequest) resourceItems.push({ href: "/resources/requests", label: "Resource requests", icon: "requests" });
  if (canViewResources) resourceItems.push({ href: "/resources/upcoming-releases", label: "Upcoming Releases", icon: "calendar", badge: upcomingReleaseCount !== null && upcomingReleaseCount > 0 ? upcomingReleaseCount : undefined });
  adminTabs.filter((tab) => RESOURCE_TAB_HREFS.includes(tab.href) && tab.href !== "/admin/resource-management").forEach((tab) => resourceItems.push(toItem(tab)));
  if (resourceItems.length > 0) groups.push({ label: "Resources", items: resourceItems });

  const performanceItems: SidebarGroup["items"] = [];
  if (hasTeamDashboard) performanceItems.push({ href: "/dashboard", label: "Dashboard", icon: "dashboard" });
  performanceItems.push({ href: "/reports", label: "Reports", icon: "reports" });
  if (hasCapability(user, "canManagePerformance")) performanceItems.push({ href: "/performance/scores", label: "All scores", icon: "reports" });
  if (hasCapability(user, "canManagePerformance")) performanceItems.push({ href: "/performance/calibration", label: "Calibration", icon: "analytics" });
  groups.push({ label: "Performance", items: performanceItems });

  const insightItems: SidebarGroup["items"] = [];
  if (hasCapability(user, "canManagePerformance") && (hasCapability(user, "canViewForecast") || hasCapability(user, "canViewCapacity"))) insightItems.push({ href: "/admin/management-360", label: "Management 360", icon: "dashboard" });
  if (isSuperAdmin(user) || hasCapability(user, "canViewPerformanceSummary")) insightItems.push({ href: "/analytics", label: "Analytics", icon: "analytics" });
  if (hasCapability(user, "canViewPerformanceSummary") && (hasCapability(user, "canViewResources") || hasCapability(user, "canViewForecast"))) insightItems.push({ href: "/analytics/workforce-performance", label: "Workforce Analytics", icon: "analytics" });
  if (insightItems.length > 0) groups.push({ label: "Insights", items: insightItems });

  const orgItems: SidebarGroup["items"] = [{ href: "/comments", label: "Announcements", icon: "announcements" }];
  if (user.role) {
    orgItems.push({
      href: "/concerns",
      label: "Score requests",
      icon: "requests",
      badge: concernsNeedingAttention !== null && concernsNeedingAttention > 0 ? concernsNeedingAttention : undefined,
    });
  }
  groups.push({ label: "Organization", items: orgItems });

  const administration = adminTabs.filter((tab) => !RESOURCE_TAB_HREFS.includes(tab.href));
  if (administration.length > 0) groups.push({ label: "Administration", items: administration.map(toItem) });

  return (
    <SidebarShell
      groups={groups}
      fullName={user.fullName}
      roleLabel={user.role?.name ?? "Super Admin"}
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
