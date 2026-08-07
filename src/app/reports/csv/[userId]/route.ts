import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import { RATING_LABEL } from "@/lib/scoring";
import { toCsv } from "@/lib/csv";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const user = await requireUser();
  const { userId: userIdParam } = await params;
  const targetUserId = Number(userIdParam);

  if (targetUserId !== user.id) {
    const scopeIds = await getVisibleScopeUserIds(user);
    if (!scopeIds.includes(targetUserId)) {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) return new NextResponse("Not found", { status: 404 });

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId },
    orderBy: { isoWeek: "asc" },
    include: { scoreItems: { orderBy: { order: "asc" } }, scorer: true },
  });

  const rows: (string | number)[][] = [];
  for (const score of scores) {
    for (const item of score.scoreItems) {
      rows.push([
        score.isoWeek,
        score.status,
        Math.round(score.averagePercent),
        score.scorer.fullName,
        item.kpiText,
        RATING_LABEL[item.rating],
        score.comment ?? "",
      ]);
    }
    if (score.scoreItems.length === 0) {
      rows.push([score.isoWeek, score.status, Math.round(score.averagePercent), score.scorer.fullName, "", "", score.comment ?? ""]);
    }
  }

  const csv = toCsv(
    ["ISO Week", "Status", "Average %", "Scored By", "KPI", "Rating", "Comment"],
    rows,
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${target.username}-scores.csv"`,
    },
  });
}
