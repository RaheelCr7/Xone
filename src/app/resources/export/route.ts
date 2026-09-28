import { NextResponse } from "next/server";
import { requireUser, hasCapability, isSuperAdmin, canViewStaffLevel } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { UTILIZATION_LABEL } from "@/lib/resourceAllocationMath";
import { toCsv } from "@/lib/csv";
import { disciplineLabel } from "@/lib/discipline";

/** Allocation Board as CSV, limited to exactly the people the board shows this user. */
export async function GET() {
   const user = await requireUser();
   if (!isSuperAdmin(user) && !hasCapability(user, "canViewResources") && !hasCapability(user, "canViewBench")) return new NextResponse("Forbidden", { status: 403 });
   const { rows } = await getAllocationBoard(user);
   const showLevel = canViewStaffLevel(user);
   const headers = ["Name", "Job title", "Discipline", "Total allocation %", "Available %", "Status", "Shared", "Leave today"];
   if (showLevel) headers.splice(2, 0, "Level");
   const csv = toCsv(
      headers,
      rows.map((row) => {
         const cells = [row.fullName, row.jobTitle ?? "", disciplineLabel(row.discipline), row.totalAllocation, row.availableCapacity, UTILIZATION_LABEL[row.status], row.isShared ? "Yes" : "No", row.leave.status === "ON_LEAVE" ? "On leave" : row.leave.status === "PARTIAL" ? "Half day" : ""];
         if (showLevel) cells.splice(2, 0, row.roleName ?? "");
         return cells;
      }),
   );
   return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="allocation-board.csv"' } });
}
