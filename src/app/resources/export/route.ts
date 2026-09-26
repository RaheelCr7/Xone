import { NextResponse } from "next/server";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { UTILIZATION_LABEL } from "@/lib/resourceAllocationMath";
import { toCsv } from "@/lib/csv";
import { disciplineLabel } from "@/lib/discipline";

/** Allocation Board as CSV, limited to exactly the people the board shows this user. */
export async function GET() {
   const user = await requireUser();
   if (!isSuperAdmin(user) && !hasCapability(user, "canViewResources") && !hasCapability(user, "canViewBench")) return new NextResponse("Forbidden", { status: 403 });
   const { rows } = await getAllocationBoard(user);
   const csv = toCsv(
      ["Name", "Role", "Discipline", "Total allocation %", "Available %", "Status", "Shared", "Leave today"],
      rows.map((row) => [row.fullName, row.roleName ?? "", disciplineLabel(row.discipline), row.totalAllocation, row.availableCapacity, UTILIZATION_LABEL[row.status], row.isShared ? "Yes" : "No", row.leave.status === "ON_LEAVE" ? "On leave" : row.leave.status === "PARTIAL" ? "Half day" : ""]),
   );
   return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="allocation-board.csv"' } });
}
