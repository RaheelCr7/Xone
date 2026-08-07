import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getVisibleScopeUserIds } from "@/lib/hierarchy";
import { toCsv } from "@/lib/csv";

export async function GET() {
  const user = await requireUser();
  const scopeIds = await getVisibleScopeUserIds(user);

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: scopeIds } },
    orderBy: [{ targetUserId: "asc" }, { isoWeek: "asc" }],
    include: { targetUser: true, scorer: true },
  });

  const rows = scores.map((score) => [
    score.targetUser.fullName,
    score.targetUser.username,
    score.isoWeek,
    score.status,
    Math.round(score.averagePercent),
    score.scorer.fullName,
    score.comment ?? "",
  ]);

  const csv = toCsv(
    ["Name", "Username", "ISO Week", "Status", "Average %", "Scored By", "Comment"],
    rows,
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="team-scores.csv"`,
    },
  });
}
