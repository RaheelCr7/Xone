"use server";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { revalidatePath } from "next/cache";
import { requireUser, requireCapability, hasCapability } from "@/lib/auth";
import { parseCSV, importEmployees, importProjects, importAssignments, importSkills } from "@/lib/resourceImport";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 2_000;

async function readImportRows(file: File) {
   if (file.size > MAX_IMPORT_BYTES) throw new Error("Import file exceeds the 2 MB limit.");
   const parsed = parseCSV(await file.text());
   if (parsed.rows.length > MAX_IMPORT_ROWS) throw new Error("Import exceeds the 2,000 row limit.");
   return parsed.rows;
}

export async function importEmployeesAction(formData: FormData) {
   const user = await requireCapability("canManageUsers");
   const file = formData.get("file") as File;
   if (!file) return { error: "No file uploaded" };

   const rows = await readImportRows(file);

   const mapped = rows.map((r) => ({
      fullName: r.fullname || r.name || r["full name"],
      username: r.username || r.user || r["employee id"],
      email: r.email,
      department: r.department || r.dept,
      role: r.role || r["staff role"],
      manager: r.manager || r.reportsTo,
      status: r.status,
   }));

   const result = await importEmployees(mapped, user.id);
   revalidatePath("/admin/users");
   return { result };
}

export async function importProjectsAction(formData: FormData) {
   await requireCapability("canCreateProjects" as any);
   const user = await requireUser();
   const file = formData.get("file") as File;
   if (!file) return { error: "No file uploaded" };

   const rows = await readImportRows(file);

   const mapped = rows.map((r) => ({
      projectCode: r.projectcode || r.code || r["project code"],
      name: r.name || r.projectname || r["project name"],
      client: r.client || r.clientname,
      projectManager: r.projectmanager || r.pm || r["project manager"],
      deliveryManager: r.deliverymanager || r.dm || r["delivery manager"],
      startDate: r.startdate || r["start date"],
      endDate: r.enddate || r.enddate || r["expected end date"] || r["end date"],
      status: r.status,
   }));

   const result = await importProjects(mapped, (user as any).id);
   revalidatePath("/admin/projects");
   return { result };
}

export async function importAssignmentsAction(formData: FormData) {
   await requireCapability("canAssignResources");
   const user = await requireUser();
   const file = formData.get("file") as File;
   if (!file) return { error: "No file uploaded" };

   const rows = await readImportRows(file);

   const mapped = rows.map((r) => ({
      username: r.username || r.user || r["employee id"],
      projectCode: r.projectcode || r.code || r["project code"],
      team: r.team,
      projectRole: r.projectrole || r.role || r["project role"],
      allocation: r.allocation || r.alloc || r["allocation %"],
      startDate: r.startdate || r["start date"],
      plannedReleaseDate: r.plannedreleasedate || r.releasedate || r["planned release date"] || r["release date"],
   }));

   const result = await importAssignments(mapped, (user as any).id);
   revalidatePath("/resources");
   return { result };
}

export async function importSkillsAction(formData: FormData) {
   await requireCapability("canManageResourceSkills");
   const user = await requireUser();
   const file = formData.get("file") as File;
   if (!file) return { error: "No file uploaded" };

   const rows = await readImportRows(file);

   const mapped = rows.map((r) => ({
      username: r.username || r.user || r["employee id"],
      skill: r.skill || r.skillname,
      category: r.category,
      proficiency: r.proficiency || r.level,
      yearsExperience: r.yearsexperience || r.experience || r.years || r["years experience"],
      isPrimary: r.isprimary || r.primary,
      lastUsedDate: r.lastuseddate || r["last used"],
   }));

   const result = await importSkills(mapped, (user as any).id, hasCapability(user, "canManageSkills"));
   revalidatePath("/admin/skills");
   return { result };
}
