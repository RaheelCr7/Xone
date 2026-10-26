import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { getPerformanceScope } from "@/lib/authorization";
import { RATING_LABEL } from "@/lib/scoring";
import { toCsv } from "@/lib/csv";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import { logAudit } from "@/lib/auditLog";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const user = await requireUser();
  const { userId: userIdParam } = await params;
  const targetUserId = Number(userIdParam);

  if (targetUserId !== user.id && !isSuperAdmin(user) && !hasCapability(user, "canExportPerformance")) {
    return new NextResponse("Not found", { status: 404 });
  }

  if (targetUserId !== user.id) {
    const scopeIds = await getPerformanceScope(user);
    if (!scopeIds.includes(targetUserId)) {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) return new NextResponse("Not found", { status: 404 });

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId },
    orderBy: [{ reviewPeriod: { startDate: "asc" } }, { submittedAt: "asc" }],
    include: { scoreItems: { orderBy: { order: "asc" } }, scorer: true, reviewPeriod: { select: { label: true } } },
  });

  const rows: (string | number)[][] = [];
  for (const score of scores) {
    for (const item of score.scoreItems) {
      rows.push([
        scorePeriodLabel(score),
        score.status,
        Math.round(score.averagePercent),
        score.scorer.fullName,
        item.kpiText,
        RATING_LABEL[item.rating],
        score.comment ?? "",
      ]);
    }
    if (score.scoreItems.length === 0) {
      rows.push([scorePeriodLabel(score), score.status, Math.round(score.averagePercent), score.scorer.fullName, "", "", score.comment ?? ""]);
    }
  }

  const csv = toCsv(
    ["Review Period", "Status", "Average %", "Scored By", "KPI", "Rating", "Comment"],
    rows,
  );
  await logAudit({ category: "USER", actorId: user.id, targetUserId, action: "EXPORT_USER_SCORES", details: `Exported ${scores.length} scores as CSV.` });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${target.username}-scores.csv"`,
    },
  });
}
