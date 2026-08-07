import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logoutAction } from "@/app/actions";
import NavLinks from "@/components/NavLinks";
import NavUserMenu from "@/components/NavUserMenu";
import NotificationBell from "@/components/NotificationBell";

export default async function Nav() {
  const user = await getCurrentUser();
  if (!user) return null;

  const isTopOfHierarchy = user.role?.isTopOfHierarchy ?? false;

  const [directReportCount, pendingApprovalCount, profile, concernsNeedingAttention, notifications, unreadNotificationCount] =
    await Promise.all([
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
    ]);
  const imageUrl = profile?.profileImageMimeType ? `/profile/image/${user.id}` : undefined;

  const hasTeamDashboard = user.isAdmin || isTopOfHierarchy || directReportCount > 0;

  const links: { href: string; label: string; badge?: number }[] = [
    { href: "/me", label: "My scorecard" },
  ];
  if (directReportCount > 0) links.push({ href: "/team", label: "Score my team" });
  if (pendingApprovalCount > 0) {
    links.push({ href: "/approvals", label: "Approvals", badge: pendingApprovalCount });
  }
  links.push({ href: "/comments", label: "All comments" });
  if (hasTeamDashboard) links.push({ href: "/dashboard", label: "Dashboard" });
  if (user.role) {
    links.push({
      href: "/concerns",
      label: "Concerns",
      badge: concernsNeedingAttention > 0 ? concernsNeedingAttention : undefined,
    });
  }
  links.push({ href: "/reports", label: "Reports" });
  if (user.isAdmin || isTopOfHierarchy) links.push({ href: "/analytics", label: "Analytics" });
  if (user.isAdmin) links.push({ href: "/admin/users", label: "Admin" });

  return (
    <header className="px-4 pt-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between gap-3 rounded-full bg-white px-4 py-2 shadow-[0_2px_24px_rgba(15,23,42,0.06)]">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex shrink-0 items-center gap-2 pl-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
                K
              </span>
              <span className="hidden whitespace-nowrap text-sm font-bold text-[#16213e] lg:inline">
                KPI Scorecard
              </span>
            </Link>
            <nav className="hidden items-center gap-0.5 md:flex">
              <NavLinks links={links} />
              <span
                className="hidden cursor-not-allowed whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium text-slate-300 lg:inline"
                title="Coming soon"
              >
                Timesheet
              </span>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <NotificationBell notifications={notifications} unreadCount={unreadNotificationCount} />
            <NavUserMenu
              fullName={user.fullName}
              roleLabel={user.role?.name ?? "Super Admin"}
              imageUrl={imageUrl}
              logoutAction={logoutAction}
            />
            <form action={logoutAction}>
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4.5 w-4.5">
                  <path
                    fillRule="evenodd"
                    d="M3 4.25A2.25 2.25 0 015.25 2h5.5A2.25 2.25 0 0113 4.25v2a.75.75 0 01-1.5 0v-2a.75.75 0 00-.75-.75h-5.5a.75.75 0 00-.75.75v11.5c0 .414.336.75.75.75h5.5a.75.75 0 00.75-.75v-2a.75.75 0 011.5 0v2A2.25 2.25 0 0110.75 18h-5.5A2.25 2.25 0 013 15.75V4.25z"
                    clipRule="evenodd"
                  />
                  <path
                    fillRule="evenodd"
                    d="M6 10a.75.75 0 01.75-.75h9.19l-2.72-2.72a.75.75 0 111.06-1.06l4 4a.75.75 0 010 1.06l-4 4a.75.75 0 11-1.06-1.06l2.72-2.72H6.75A.75.75 0 016 10z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            </form>
          </div>
        </div>

        <nav className="mt-2 flex items-center gap-0.5 overflow-x-auto rounded-full bg-white px-2 py-1.5 shadow-[0_2px_24px_rgba(15,23,42,0.06)] md:hidden">
          <NavLinks links={links} />
        </nav>
      </div>
    </header>
  );
}
