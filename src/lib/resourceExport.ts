/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import { toCsv } from "@/lib/csv";

export function toCSV(headers: string[], rows: Record<string, string>[]): string {
   return toCsv(headers, rows.map((row) => headers.map((header) => row[header] ?? "")));
}

export function exportAllocationBoard(users: any[]): string {
   const headers = ["Name", "Role", "Department", "Total Allocation", "Available Capacity", "Status"];
   const rows = users.map((u) => ({
      Name: u.fullName || "",
      Role: u.roleName || "",
      Department: u.departmentName || "",
      "Total Allocation": `${u.totalAllocation || 0}%`,
      "Available Capacity": `${u.availableCapacity || 0}%`,
      Status: u.status || "",
   }));
   return toCSV(headers, rows);
}

export function exportBench(users: any[]): string {
   const headers = ["Name", "Role", "Department", "Manager", "Skills", "Available Since"];
   const rows = users.map((u) => ({
      Name: u.fullName || "",
      Role: u.roleName || "",
      Department: u.departmentName || "",
      Manager: u.managerName || "",
      Skills: (u.skills || []).join("; "),
      "Available Since": u.benchFrom?.toISOString().slice(0, 10) || "",
   }));
   return toCSV(headers, rows);
}

export function exportUpcomingReleases(releases: any[]): string {
   const headers = ["Resource", "Project", "Team", "Allocation", "Release Date"];
   const rows = releases.map((r: any) => ({
      Resource: r.user?.fullName || r.resource || "",
      Project: r.project?.name || r.project || "",
      Team: r.projectTeam?.name || r.team || "",
      Allocation: `${r.allocationPercentage || 0}%`,
      "Release Date": r.plannedReleaseDate?.toISOString().slice(0, 10) || "",
   }));
   return toCSV(headers, rows);
}

export function exportResourceRequests(requests: any[]): string {
   const headers = ["ID", "Project", "Role", "Resources", "Filled", "Priority", "Status", "Required From"];
   const rows = requests.map((r: any) => ({
      ID: String(r.id || ""),
      Project: r.project?.name || r.project || "",
      Role: r.requiredStaffRole?.name || r.role || "",
      Resources: String(r.numberOfResources || ""),
      Filled: String(r._count?.assignments || r.filled || 0),
      Priority: r.priority || "",
      Status: r.status || "",
      "Required From": r.requiredFromDate?.toISOString().slice(0, 10) || "",
   }));
   return toCSV(headers, rows);
}

export function exportSkillsMatrix(users: any[], skills: any[]): string {
   const headers = ["Resource", "Role", "Department", ...skills.map((s: any) => s.name)];
   const rows = users.map((u: any) => {
      const row: Record<string, string> = {
         Resource: u.fullName || "",
         Role: u.roleName || "",
         Department: u.departmentName || "",
      };
      for (const skill of skills) {
         const userSkill = u.skillMap?.get(skill.id);
         row[skill.name] = userSkill ? userSkill.proficiencyLevel : "—";
      }
      return row;
   });
   return toCSV(headers, rows);
}
