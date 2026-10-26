import { NextResponse } from "next/server";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toCsv } from "@/lib/csv";
import { logAudit } from "@/lib/auditLog";

const MAX_ROWS = 5000;

/** Audit log as CSV (the same permission as the page). Newest first, capped. */
export async function GET(request: Request) {
   const user = await requireUser();
   if (!isSuperAdmin(user) && !hasCapability(user, "canViewAuditLog")) return new NextResponse("Forbidden", { status: 403 });
   const tab = new URL(request.url).searchParams.get("tab") === "user" ? "USER" : "ADMIN";
   const entries = await prisma.auditLog.findMany({ where: { category: tab }, orderBy: { createdAt: "desc" }, take: MAX_ROWS, include: { actor: { select: { fullName: true } }, targetUser: { select: { fullName: true } } } });
   await logAudit({ category: "ADMIN", actorId: user.id, action: "EXPORT_AUDIT_LOG", details: `Exported ${entries.length} ${tab.toLowerCase()} audit entries as CSV.` });
   const csv = toCsv(
      ["When", "Category", "Action", "Actor", "Target", "Details"],
      entries.map((entry) => [entry.createdAt.toISOString(), entry.category, entry.action, entry.actor?.fullName ?? "", entry.targetUser?.fullName ?? "", entry.details ?? ""]),
   );
   return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="audit-log-${tab.toLowerCase()}.csv"` } });
}
