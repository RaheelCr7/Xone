import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import { computeWarningStatus } from "@/lib/warnings";
import ScoreHistoryList from "@/components/ScoreHistoryList";
import WarningBadge from "@/components/WarningBadge";

export default async function OverviewDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const user = await requireUser();
  const canSeeOverview = user.role === "DEV_MANAGER" || user.role === "DELIVERY_HEAD" || user.isAdmin;
  if (!canSeeOverview) redirect("/");

  const { userId } = await params;
  const targetUserId = Number(userId);

  const scopeIds = await getVisibleScopeUserIds(user);
  if (!scopeIds.includes(targetUserId)) redirect("/overview");

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) notFound();

  const warningStatus = await computeWarningStatus(target.id, target.role);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold text-neutral-900">{target.fullName}</h1>
        <WarningBadge status={warningStatus} />
      </div>

      <div className="mt-6">
        <ScoreHistoryList userId={target.id} />
      </div>
    </div>
  );
}
