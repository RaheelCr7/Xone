import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getLeaveCalendar } from "@/lib/leave/leaveQueries";
import { formatCalendarDay, LeaveRuleError, portionLabel, type LeaveStatusValue } from "@/lib/leave/leaveRules";
import { toCsv } from "@/lib/csv";
import { logAudit } from "@/lib/auditLog";

const STATUSES: LeaveStatusValue[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];

/** Leave list as CSV with the same visibility and filters as the page. Never includes the free-text reason. */
export async function GET(request: Request) {
   const user = await requireUser();
   const q = new URL(request.url).searchParams;
   const num = (value: string | null) => (value && Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined);
   try {
      const calendar = await getLeaveCalendar(user, {
         from: q.get("from") ?? undefined, to: q.get("to") ?? undefined,
         projectId: num(q.get("projectId")), departmentId: num(q.get("departmentId")), leaveTypeId: num(q.get("leaveTypeId")),
         status: STATUSES.find((status) => status === q.get("status")),
      });
      await logAudit({ category: "USER", actorId: user.id, action: "EXPORT_TEAM_LEAVE", details: `Exported ${calendar.rows.length} leave rows as CSV.` });
      const csv = toCsv(
         ["Person", "Leave type", "Start", "Start portion", "End", "End portion", "Status"],
         calendar.rows.map((row) => [row.userName, row.leaveType, formatCalendarDay(row.startDate), portionLabel(row.startPortion), formatCalendarDay(row.endDate), portionLabel(row.endPortion), row.status.toLowerCase()]),
      );
      return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="team-leave.csv"' } });
   } catch (error) {
      if (error instanceof LeaveRuleError) return new NextResponse(error.message, { status: 400 });
      throw error;
   }
}
