import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logoutAction } from "@/app/actions";

export default async function Nav() {
  const user = await getCurrentUser();
  if (!user) return null;

  const [directReportCount, pendingApprovalCount] = await Promise.all([
    prisma.user.count({ where: { reportsToId: user.id, isActive: true } }),
    prisma.weeklyScore.count({ where: { currentApproverId: user.id, status: "PENDING" } }),
  ]);

  const canSeeOverview = user.role === "DEV_MANAGER" || user.role === "DELIVERY_HEAD" || user.isAdmin;

  const links: { href: string; label: string; badge?: number }[] = [
    { href: "/me", label: "My scorecard" },
  ];
  if (directReportCount > 0) links.push({ href: "/team", label: "Score my team" });
  if (pendingApprovalCount > 0) {
    links.push({ href: "/approvals", label: "Approvals", badge: pendingApprovalCount });
  }
  links.push({ href: "/comments", label: "All comments" });
  if (canSeeOverview) links.push({ href: "/overview", label: "Full overview" });
  if (user.isAdmin) links.push({ href: "/admin/users", label: "Admin" });

  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="text-sm font-semibold text-neutral-900">
            KPI Scorecard
          </Link>
          <nav className="flex items-center gap-4">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm text-neutral-600 hover:text-neutral-900"
              >
                {link.label}
                {link.badge ? (
                  <span className="ml-1 rounded-full bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
                    {link.badge}
                  </span>
                ) : null}
              </Link>
            ))}
            <span className="cursor-not-allowed text-sm text-neutral-400" title="Coming soon">
              Timesheet
            </span>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-neutral-500">{user.fullName}</span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="text-sm text-neutral-600 hover:text-neutral-900"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
