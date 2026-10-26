/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { prisma } from "@/lib/prisma";
import { writeOperationalAudit } from "@/lib/auditLog";
import { createAssignment } from "@/lib/resourceAssignments";

export interface ImportResult {
   totalRows: number;
   validRows: number;
   invalidRows: number;
   duplicates: number;
   imported: number;
   errors: { row: number; errors: string[] }[];
   warnings: { row: number; warnings: string[] }[];
}

// ─── Project Import ───

export interface ProjectImportRow {
   projectCode?: string;
   name?: string;
   client?: string;
   projectManager?: string;
   deliveryManager?: string;
   startDate?: string;
   endDate?: string;
   status?: string;
}

async function resolveProjectManager(reference: string): Promise<number> {
   const value = reference.trim();
   const stable = await prisma.user.findMany({ where: { OR: [{ username: value }, { email: value }] }, select: { id: true }, take: 2 });
   if (stable.length > 1) throw new Error(`Manager '${value}' matches multiple accounts; use an unambiguous username or email.`);
   if (stable.length === 1) return stable[0].id;
   const byName = await prisma.user.findMany({ where: { fullName: value }, select: { id: true }, take: 2 });
   if (byName.length !== 1) throw new Error(byName.length ? `Manager '${value}' is ambiguous; use username or email.` : `Manager '${value}' not found.`);
   return byName[0].id;
}

export async function importProjects(rows: ProjectImportRow[], importedBy: number): Promise<ImportResult> {
   const result: ImportResult = { totalRows: rows.length, validRows: 0, invalidRows: 0, duplicates: 0, imported: 0, errors: [], warnings: [] };

   for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const errors: string[] = [];

      if (!row.projectCode?.trim()) errors.push("Project code is required");
      if (!row.name?.trim()) errors.push("Project name is required");

      if (errors.length > 0) {
         result.invalidRows++;
         result.errors.push({ row: i + 1, errors });
         continue;
      }

      const existing = await prisma.project.findUnique({ where: { projectCode: row.projectCode! } });
      if (existing) {
         result.duplicates++;
         result.warnings.push({ row: i + 1, warnings: [`Project '${row.projectCode}' already exists — skipped`] });
         continue;
      }

      // Resolve managers
      let pmUserId: number | null = null;
      let dmUserId: number | null = null;

      try {
         if (row.projectManager) pmUserId = await resolveProjectManager(row.projectManager);
         if (row.deliveryManager) dmUserId = await resolveProjectManager(row.deliveryManager);
         await prisma.$transaction(async (tx) => {
            const project = await tx.project.create({
               data: {
               projectCode: row.projectCode!.trim(),
               name: row.name!.trim(),
               clientName: row.client?.trim() || null,
               projectManagerUserId: pmUserId,
               deliveryManagerUserId: dmUserId,
               startDate: row.startDate ? new Date(row.startDate) : null,
               expectedEndDate: row.endDate ? new Date(row.endDate) : null,
               status: (row.status as any) || "ACTIVE",
               },
            });
            await writeOperationalAudit(tx, { category: "ADMIN", actorId: importedBy, action: "PROJECT_IMPORTED", details: `Imported project #${project.id} "${project.projectCode}".` });
         });
         result.imported++;
         result.validRows++;
      } catch (e: any) {
         result.invalidRows++;
         result.errors.push({ row: i + 1, errors: [e.message || "Import failed"] });
      }
   }

   return result;
}

// ─── Assignment Import ───

export interface AssignmentImportRow {
   username?: string;
   projectCode?: string;
   team?: string;
   projectRole?: string;
   allocation?: string;
   startDate?: string;
   plannedReleaseDate?: string;
}

export async function importAssignments(rows: AssignmentImportRow[], importedBy: number): Promise<ImportResult> {
   const result: ImportResult = { totalRows: rows.length, validRows: 0, invalidRows: 0, duplicates: 0, imported: 0, errors: [], warnings: [] };

   // Resolve every referenced person, project and team up front instead of three lookups per row.
   const usernames = [...new Set(rows.map((row) => row.username).filter((value): value is string => !!value))];
   const projectCodes = [...new Set(rows.map((row) => row.projectCode).filter((value): value is string => !!value))];
   const [users, projects] = await Promise.all([
      prisma.user.findMany({ where: { username: { in: usernames } }, select: { id: true, username: true } }),
      prisma.project.findMany({ where: { projectCode: { in: projectCodes } }, select: { id: true, projectCode: true } }),
   ]);
   const userByName = new Map(users.map((user) => [user.username, user]));
   const projectByCode = new Map(projects.map((project) => [project.projectCode, project]));
   const teams = await prisma.projectTeam.findMany({ where: { projectId: { in: projects.map((project) => project.id) }, active: true }, select: { id: true, projectId: true, name: true } });

   for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const errors: string[] = [];
      if (!row.username?.trim()) errors.push("Username is required");
      if (!row.projectCode?.trim()) errors.push("Project code is required");
      if (!row.allocation?.trim()) errors.push("Allocation is required");

      const allocation = Number(row.allocation);
      if (!Number.isInteger(allocation) || allocation <= 0 || allocation > 100) errors.push("Allocation must be an integer between 1 and 100");

      if (errors.length > 0) {
         result.invalidRows++;
         result.errors.push({ row: i + 1, errors });
         continue;
      }

      // Resolve references
      const user = userByName.get(row.username!);
      if (!user) { result.invalidRows++; result.errors.push({ row: i + 1, errors: [`User '${row.username}' not found`] }); continue; }

      const project = projectByCode.get(row.projectCode!);
      if (!project) { result.invalidRows++; result.errors.push({ row: i + 1, errors: [`Project '${row.projectCode}' not found`] }); continue; }

      let teamId: number | null = null;
      if (row.team) {
         const teamName = row.team.trim();
         const matching = teams.filter((team) => team.projectId === project.id && team.name === teamName);
         if (matching.length === 1) teamId = matching[0].id;
         else errors.push(matching.length ? `Team '${row.team}' is ambiguous in project` : `Team '${row.team}' not found in project`);
      }

      if (row.startDate && isNaN(Date.parse(row.startDate))) errors.push("Invalid start date");
      if (row.plannedReleaseDate && isNaN(Date.parse(row.plannedReleaseDate))) errors.push("Invalid release date");

      if (errors.length > 0) {
         result.invalidRows++;
         result.errors.push({ row: i + 1, errors });
         continue;
      }

      try {
         const startDate = row.startDate ? new Date(row.startDate) : new Date();
         const duplicate = await prisma.projectResourceAssignment.findFirst({ where: { userId: user.id, projectId: project.id, projectTeamId: teamId, startDate } });
         if (duplicate) { result.duplicates++; result.warnings.push({ row: i + 1, warnings: ["Identical assignment already exists — skipped"] }); continue; }
         await createAssignment({ projectId: project.id, projectTeamId: teamId, userId: user.id, projectRole: row.projectRole?.trim() || null, allocationPercentage: allocation, startDate, plannedReleaseDate: row.plannedReleaseDate ? new Date(row.plannedReleaseDate) : null, assignedByUserId: importedBy });
         result.imported++;
         result.validRows++;
      } catch (e: any) {
         result.invalidRows++;
         result.errors.push({ row: i + 1, errors: [e.message || "Import failed"] });
      }
   }

   return result;
}

// ─── CSV Parser ───

export function parseCSV(content: string): { headers: string[]; rows: Record<string, string>[] } {
   const records: string[][] = [];
   let record: string[] = [];
   let field = "";
   let quoted = false;
   for (let i = 0; i < content.length; i++) {
      const char = content[i];
      if (quoted && char === '"' && content[i + 1] === '"') { field += '"'; i++; continue; }
      if (char === '"') { quoted = !quoted; continue; }
      if (!quoted && char === ",") { record.push(field); field = ""; continue; }
      if (!quoted && (char === "\n" || char === "\r")) {
         if (char === "\r" && content[i + 1] === "\n") i++;
         record.push(field);
         if (record.some((value) => value.length > 0)) records.push(record);
         record = []; field = ""; continue;
      }
      field += char;
   }
   if (quoted) throw new Error("CSV contains an unterminated quoted field");
   record.push(field);
   if (record.some((value) => value.length > 0)) records.push(record);
   if (records.length < 2) return { headers: [], rows: [] };

   const headers = records[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ""));
   const rows: Record<string, string>[] = [];
   for (let i = 1; i < records.length; i++) {
      const values = records[i];
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
         row[h] = values[idx]?.trim() || "";
      });
      rows.push(row);
   }

   return { headers, rows };
}
