import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import type { AuditCategory } from "@/generated/prisma/client";

const PAGE_SIZE = 50;

const ACTION_LABEL: Record<string, string> = {
  USER_CREATED: "User created",
  USER_UPDATED: "User updated",
  USER_ADMIN_FLAG_CHANGED: "Super Admin access changed",
  USER_ADMIN_ROLE_CHANGED: "Admin Role changed",
  ADMIN_ROLE_CREATED: "Admin Role created",
  ADMIN_ROLE_UPDATED: "Admin Role updated",
  ADMIN_ROLE_DELETED: "Admin Role deleted",
  USER_DEACTIVATED: "User removed",
  USER_REACTIVATED: "User reactivated",
  USER_SUSPENDED: "User suspended",
  USER_UNSUSPENDED: "User unsuspended",
  PASSWORD_RESET: "Password reset",
  PROFILE_UPDATED: "Profile updated",
  RESOURCE_TEAM_LEAD_BACKFILLED: "Team Lead assigned (backfill)",
  LEAVE_SUBMITTED: "Leave submitted",
  LEAVE_APPROVED: "Leave approved",
  LEAVE_REJECTED: "Leave rejected",
  LEAVE_CANCELLED: "Leave cancelled",
  LEAVE_RECORDED: "Leave recorded on behalf",
  LEAVE_TYPE_CREATED: "Leave type created",
  LEAVE_TYPE_UPDATED: "Leave type updated",
  LEAVE_TYPE_ACTIVATED: "Leave type activated",
  LEAVE_TYPE_DEACTIVATED: "Leave type deactivated",
  RESOURCE_ASSIGNED: "Resource assigned",
  RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED: "Future assignment scheduled",
  RESOURCE_MOVED: "Resource moved",
  RESOURCE_TEAM_LEAD_CHANGED: "Team Lead changed (resource)",
  RESOURCE_ASSIGNMENT_UPDATED: "Assignment updated",
  RESOURCE_RELEASE_SCHEDULED: "Release scheduled",
  RESOURCE_RELEASE_CHANGED: "Release date changed",
  PROJECT_DEVELOPMENT_MANAGER_CHANGED: "Development Manager changed",
  PROJECT_TEAM_LEAD_ADDED: "Team Lead added",
  PROJECT_TEAM_LEAD_REMOVED: "Team Lead removed",
  PROJECT_TEAM_LEAD_CHANGED: "Team Lead replaced",
  SCORE_SUBMITTED: "Score submitted",
  SCORE_STEP_APPROVED: "Score step approved",
  SCORE_APPROVED: "Score approved",
  SCORE_REJECTED: "Score changes requested",
  CONCERN_RAISED: "Request raised",
  CONCERN_RESOLVED: "Request resolved",
};

const TABS: { category: AuditCategory; label: string; description: string }[] = [
  {
    category: "ADMIN",
    label: "Admin actions",
    description: "Employee management, roles, and other admin-only changes.",
  },
  {
    category: "USER",
    label: "User activity",
    description: "Scores, approvals, and requests raised by everyday users of the app.",
  },
];

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ count?: string; tab?: string }>;
}) {
  await requireCapability("canViewAuditLog");
  const { count, tab } = await searchParams;

  const category: AuditCategory = tab === "user" ? "USER" : "ADMIN";
  const take = Math.max(PAGE_SIZE, Number(count) || PAGE_SIZE);

  const entries = await prisma.auditLog.findMany({
    where: { category },
    orderBy: { createdAt: "desc" },
    take: take + 1,
    include: { actor: true, targetUser: true },
  });
  const hasMore = entries.length > take;
  const rows = entries.slice(0, take);
  const activeTab = TABS.find((t) => t.category === category)!;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-3xl font-bold text-ink">Audit log</h1>
      <p className="mt-1 text-sm text-slate-500">{activeTab.description}</p>

      <div className="mt-6 flex gap-2">
        {TABS.map((t) => (
          <a
            key={t.category}
            href={`/admin/audit-log?tab=${t.category.toLowerCase()}`}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              t.category === category
                ? "bg-primary text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {t.label}
          </a>
        ))}
      </div>

      <div className="mt-3 text-right"><a href={`/admin/audit-log/export?tab=${category.toLowerCase()}`} className="rounded-full bg-slate-100 px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200" data-testid="export-audit">Export CSV</a></div>
      <Card className="mt-4 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">By</th>
              <th className="px-4 py-3">Affecting</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={entry.id} className="border-b border-slate-50 align-top last:border-0">
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">
                  {entry.createdAt.toLocaleString()}
                </td>
                <td className="px-4 py-3">
                  <Badge variant="neutral">{ACTION_LABEL[entry.action] ?? entry.action}</Badge>
                </td>
                <td className="px-4 py-3 text-slate-600">{entry.actor?.fullName ?? "System"}</td>
                <td className="px-4 py-3 text-slate-600">{entry.targetUser?.fullName ?? "—"}</td>
                <td className="px-4 py-3 text-slate-500">{entry.details ?? "—"}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No audit entries yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {hasMore && (
        <a
          href={`/admin/audit-log?tab=${category.toLowerCase()}&count=${take + PAGE_SIZE}`}
          className="mt-3 block rounded-2xl border border-slate-200 py-3 text-center text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          Load more
        </a>
      )}
    </div>
  );
}
