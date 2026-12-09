import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasTeamDashboard } from "@/lib/hierarchy";
import { getPerformanceScope } from "@/lib/authorization";
import { computeWarningStatus } from "@/lib/warnings";
import { currentMonthKey } from "@/lib/isoWeek";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";
import MonthPicker from "@/components/MonthPicker";
import Avatar from "@/components/ui/Avatar";
import { avatarUrl } from "@/lib/avatarUrl";

export default async function DashboardDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  if (!(await hasTeamDashboard(user))) redirect("/home");

  const { userId } = await params;
  const targetUserId = Number(userId);
  const { month } = await searchParams;
  const monthKey = month ?? currentMonthKey();

  const scopeIds = await getPerformanceScope(user);
  if (!scopeIds.includes(targetUserId)) redirect("/dashboard");

  const target = await withAutomaticRelations(await prisma.user.findUnique({ where: { id: targetUserId }, include: { role: true } }));
  if (!target) notFound();

  const warningStatus = await computeWarningStatus(target.id, target.role?.warningPolicyApplies ?? false);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex items-center gap-3">
        <Avatar name={target.fullName} size={40} imageUrl={avatarUrl(target)} />
        <div>
          <h1 className="text-2xl font-bold text-ink">{target.fullName}</h1>
          <WarningBadge status={warningStatus} />
        </div>
      </div>

      <div className="mt-6">
        <MonthPicker basePath={`/dashboard/${target.id}`} monthKey={monthKey} />
      </div>

      <div className="mt-4">
        <ScoreHistoryList userId={target.id} monthKey={monthKey} />
      </div>
    </div>
  );
}
