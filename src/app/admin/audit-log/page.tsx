import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const PAGE_SIZE = 50;

const ACTION_LABEL: Record<string, string> = {
  USER_CREATED: "User created",
  USER_UPDATED: "User updated",
  USER_ADMIN_FLAG_CHANGED: "Admin access changed",
  USER_DEACTIVATED: "User removed",
  USER_REACTIVATED: "User reactivated",
  PASSWORD_RESET: "Password reset",
  PROFILE_UPDATED: "Profile updated",
  SCORE_STEP_APPROVED: "Score step approved",
  SCORE_APPROVED: "Score approved",
  SCORE_REJECTED: "Score changes requested",
  CONCERN_RAISED: "Concern raised",
  CONCERN_RESOLVED: "Concern resolved",
};

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ count?: string }>;
}) {
  await requireAdmin();
  const { count } = await searchParams;

  const take = Math.max(PAGE_SIZE, Number(count) || PAGE_SIZE);

  const entries = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: take + 1,
    include: { actor: true, targetUser: true },
  });
  const hasMore = entries.length > take;
  const rows = entries.slice(0, take);

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">Audit log</h1>
      <p className="mt-1 text-sm text-slate-500">
        A trail of sensitive admin and scoring actions — who did what, and to whom.
      </p>

      <Card className="mt-6 overflow-x-auto p-0">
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
          href={`/admin/audit-log?count=${take + PAGE_SIZE}`}
          className="mt-3 block rounded-2xl border border-slate-200 py-3 text-center text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          Load more
        </a>
      )}
    </div>
  );
}
