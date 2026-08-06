import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import { computeWarningStatus } from "@/lib/warnings";
import { currentMonthKey } from "@/lib/isoWeek";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";
import MonthPicker from "@/components/MonthPicker";

export default async function OverviewDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  const canSeeOverview = user.isAdmin || user.role?.seesFullOverview;
  if (!canSeeOverview) redirect("/");

  const { userId } = await params;
  const targetUserId = Number(userId);
  const { month } = await searchParams;
  const monthKey = month ?? currentMonthKey();

  const scopeIds = await getVisibleScopeUserIds(user);
  if (!scopeIds.includes(targetUserId)) redirect("/overview");

  const target = await prisma.user.findUnique({ where: { id: targetUserId }, include: { role: true } });
  if (!target) notFound();

  const warningStatus = await computeWarningStatus(target.id, target.role?.warningPolicyApplies ?? false);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold text-neutral-900">{target.fullName}</h1>
        <WarningBadge status={warningStatus} />
      </div>

      <div className="mt-6">
        <MonthPicker basePath={`/overview/${target.id}`} monthKey={monthKey} />
      </div>

      <div className="mt-4">
        <ScoreHistoryList userId={target.id} monthKey={monthKey} />
      </div>
    </div>
  );
}
