import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logoutAction } from "@/app/actions";
import Avatar from "@/components/ui/Avatar";
import NavLinks from "@/components/NavLinks";

export default async function Nav() {
  const user = await getCurrentUser();
  if (!user) return null;

  const [directReportCount, pendingApprovalCount] = await Promise.all([
    prisma.user.count({ where: { reportsToId: user.id, isActive: true } }),
    prisma.weeklyScore.count({ where: { currentApproverId: user.id, status: "PENDING" } }),
  ]);

  const hasTeamDashboard = user.isAdmin || user.role?.isTopOfHierarchy || directReportCount > 0;

  const links: { href: string; label: string; badge?: number }[] = [
    { href: "/me", label: "My scorecard" },
  ];
  if (directReportCount > 0) links.push({ href: "/team", label: "Score my team" });
  if (pendingApprovalCount > 0) {
    links.push({ href: "/approvals", label: "Approvals", badge: pendingApprovalCount });
  }
  links.push({ href: "/comments", label: "All comments" });
  if (hasTeamDashboard) links.push({ href: "/dashboard", label: "Dashboard" });
  if (user.isAdmin) links.push({ href: "/admin/users", label: "Admin" });

  return (
    <header className="px-4 pt-4">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between gap-3 overflow-x-auto rounded-full bg-white px-4 py-2 shadow-[0_2px_24px_rgba(15,23,42,0.06)]">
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
          <div className="flex shrink-0 items-center gap-3">
            <Avatar name={user.fullName} />
            <div className="hidden text-right whitespace-nowrap lg:block">
              <p className="text-sm font-semibold leading-tight text-[#16213e]">{user.fullName}</p>
              <p className="text-xs leading-tight text-slate-400">{user.role?.name ?? "Super Admin"}</p>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                Sign out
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
