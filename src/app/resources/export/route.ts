import { NextResponse } from "next/server";
import { requireUser, hasCapability, isSuperAdmin, canViewStaffLevel } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { prisma } from "@/lib/prisma";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import { buildAllocationSheet, buildUnitWorkbookSheets, buildWorkbookSheets, type WorkbookSheet } from "@/lib/resourceSheet";
import ExcelJS from "exceljs";
import { UTILIZATION_LABEL } from "@/lib/resourceAllocationMath";
import { toCsv } from "@/lib/csv";
import { disciplineLabel } from "@/lib/discipline";
import { logAudit } from "@/lib/auditLog";

function addSheets(workbook: ExcelJS.Workbook, sheets: WorkbookSheet[]) {
   for (const sheet of sheets) {
      const ws = workbook.addWorksheet(sheet.name, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.addRow(sheet.headers);
      for (const row of sheet.rows) ws.addRow(row);
      const header = ws.getRow(1);
      header.font = { bold: true, color: { argb: "FFFFFFFF" } };
      header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
      ws.columns.forEach((column, i) => {
         const longest = Math.max(sheet.headers[i].length, ...sheet.rows.map((row) => String(row[i] ?? "").length));
         column.width = Math.min(40, longest + 3);
      });
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.headers.length } };
      if (sheet.notes && sheet.notes.length > 0) {
         ws.addRow([]);
         for (const note of sheet.notes) {
            const row = ws.addRow([note]);
            row.getCell(1).font = { italic: true, color: { argb: "FF5F5E5A" } };
         }
      }
   }
}

/** Allocation Board as CSV or Excel, limited to exactly the people the board shows this user. Optional ?unit= and ?department= follow the screen's filters. */
export async function GET(request: Request) {
   const user = await requireUser();
   if (!isSuperAdmin(user) && !hasCapability(user, "canViewResources") && !hasCapability(user, "canViewBench")) return new NextResponse("Forbidden", { status: 403 });
   const { rows: allRows } = await getAllocationBoard(user);
   const query = new URL(request.url).searchParams;
   const scopeUnitId = query.get("unit") && Number.isInteger(Number(query.get("unit"))) ? Number(query.get("unit")) : null;
   const departmentId = query.get("department") && Number.isInteger(Number(query.get("department"))) ? Number(query.get("department")) : null;
   const rows = allRows.filter((row) => departmentId === null || row.departmentId === departmentId);
   const showLevel = canViewStaffLevel(user);
   const params = new URL(request.url).searchParams;
   await logAudit({
      category: "USER",
      actorId: user.id,
      action: "EXPORT_ALLOCATION",
      details: `Exported the allocation board: ${rows.length} people, sheet=${params.get("sheet") ?? "allocation"}, format=${params.get("format") ?? "csv"}, unit=${scopeUnitId ?? "all"}, department=${departmentId ?? "all"}.`,
   });
   if (params.get("sheet") !== "summary") {
      const ids = rows.map((row) => row.userId);
      const [people, assignments] = await Promise.all([
         prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, reportsTo: { select: { fullName: true } } } }),
         prisma.projectResourceAssignment.findMany({
            where: { userId: { in: ids }, status: { not: "CANCELLED" } },
            include: { project: { select: { name: true, unitId: true, developmentManager: { select: { fullName: true } } } }, teamLead: { select: { fullName: true } } },
            orderBy: [{ userId: "asc" }, { startDate: "asc" }],
         }),
      ]);
      const reportsTo = new Map(people.map((p) => [p.id, p.reportsTo?.fullName ?? null]));
      const today = new Date();
      const current = assignments.filter((a) => isAssignmentEffective({ allocationPercentage: a.allocationPercentage, startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate, actualReleaseDate: a.actualReleaseDate, status: a.status }, today));
      const sheetPeople = rows.map((row) => ({ unitId: row.unitId, userId: row.userId, fullName: row.fullName, jobTitle: row.jobTitle, level: row.roleName, discipline: disciplineLabel(row.discipline), departmentName: row.departmentName, reportsTo: reportsTo.get(row.userId) ?? null, isManagement: row.departmentName === "Management", requiresProject: row.requiresProject }));
      const sheetAssignments = current.map((a) => ({ projectUnitId: a.project.unitId, userId: a.userId, projectName: a.project.name, projectRole: a.projectRole, teamLead: a.teamLead?.fullName ?? null, developmentManager: a.project.developmentManager?.fullName ?? null, allocationPercentage: a.allocationPercentage, startDate: a.startDate, plannedReleaseDate: a.plannedReleaseDate }));
      const stamp = today.toISOString().slice(0, 10);
      const units = await prisma.unit.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, head: { select: { fullName: true } } } });
      const scopedUnit = scopeUnitId === null ? null : units.find((u) => u.id === scopeUnitId) ?? null;
      const unitSlug = scopedUnit ? `_${scopedUnit.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : "";
      if (params.get("format") === "xlsx") {
         const workbook = new ExcelJS.Workbook();
         const sheets = params.get("layout") === "project"
            ? buildWorkbookSheets(sheetPeople, sheetAssignments, showLevel)
            : buildUnitWorkbookSheets(units.map((u) => ({ id: u.id, name: u.name, head: u.head?.fullName ?? null })), sheetPeople, sheetAssignments, showLevel, scopedUnit?.id ?? null);
         addSheets(workbook, sheets);
         const buffer = await workbook.xlsx.writeBuffer();
         const layoutSlug = params.get("layout") === "project" ? "" : scopedUnit ? "" : "_by-unit";
         return new NextResponse(new Uint8Array(buffer as ArrayBuffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="resource-allocation_${stamp}${unitSlug}${layoutSlug}.xlsx"` } });
      }
      if (scopedUnit) {
         const inUnit = new Set(sheetAssignments.filter((a) => a.projectUnitId === scopedUnit.id).map((a) => a.userId));
         const scopedPeople = sheetPeople.filter((p) => p.unitId === scopedUnit.id || inUnit.has(p.userId));
         const scopedAssignments = sheetAssignments.filter((a) => a.projectUnitId === scopedUnit.id);
         const scopedSheet = buildAllocationSheet(scopedPeople, scopedAssignments, showLevel);
         return new NextResponse("\uFEFF" + toCsv(scopedSheet.headers, scopedSheet.rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="resource-allocation_${stamp}${unitSlug}.csv"` } });
      }
      const sheet = buildAllocationSheet(sheetPeople, sheetAssignments, showLevel);
      return new NextResponse("\uFEFF" + toCsv(sheet.headers, sheet.rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="resource-allocation_${stamp}.csv"` } });
   }
   const headers = ["Name", "Job title", "Discipline", "Total allocation %", "Available %", "Status", "Shared", "Leave today"];
   if (showLevel) headers.splice(2, 0, "Level");
   const csv = toCsv(
      headers,
      rows.map((row) => {
         const cells = [row.fullName, row.jobTitle ?? "", disciplineLabel(row.discipline), row.totalAllocation, row.availableCapacity, row.status === "BENCH" && !row.requiresProject ? "No project needed" : UTILIZATION_LABEL[row.status], row.isShared ? "Yes" : "No", row.leave.status === "ON_LEAVE" ? "On leave" : row.leave.status === "PARTIAL" ? "Half day" : ""];
         if (showLevel) cells.splice(2, 0, row.roleName ?? "");
         return cells;
      }),
   );
   return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="people-summary.csv"' } });
}
