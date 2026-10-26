import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { getPerformanceScope } from "@/lib/authorization";
import { toCsv } from "@/lib/csv";
import { scorePeriodLabel } from "@/lib/reviewPeriodDisplay";
import { logAudit } from "@/lib/auditLog";

export async function GET() {
  const user = await requireUser();
  if (!isSuperAdmin(user) && !hasCapability(user, "canExportPerformance")) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const scopeIds = await getPerformanceScope(user);

  const scores = await prisma.weeklyScore.findMany({
    where: { targetUserId: { in: scopeIds } },
    orderBy: [{ targetUserId: "asc" }, { reviewPeriod: { startDate: "asc" } }, { submittedAt: "asc" }],
    include: { targetUser: true, scorer: true, reviewPeriod: { select: { label: true } } },
  });

  const assignments = await prisma.projectResourceAssignment.findMany({
    where: { userId: { in: scopeIds }, status: { not: "CANCELLED" } },
    select: { userId: true, project: { select: { name: true } } },
  });
  const projectsByUser = new Map<number, Set<string>>();
  for (const a of assignments) projectsByUser.set(a.userId, (projectsByUser.get(a.userId) ?? new Set()).add(a.project.name));

  const rows = scores.map((score) => [
    score.targetUser.fullName,
    score.targetUser.username,
    [...(projectsByUser.get(score.targetUserId) ?? [])].join("; "),
    scorePeriodLabel(score),
    score.status,
    Math.round(score.averagePercent),
    score.scorer.fullName,
    score.comment ?? "",
  ]);

  const csv = toCsv(
    ["Name", "Username", "Project", "Review Period", "Status", "Average %", "Scored By", "Comment"],
    rows,
  );
  await logAudit({ category: "USER", actorId: user.id, action: "EXPORT_TEAM_SCORES", details: `Exported ${scores.length} scores for ${scopeIds.length} people as CSV.` });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="team-scores.csv"`,
    },
  });
}
