export interface SheetPerson {
   userId: number;
   fullName: string;
   jobTitle: string | null;
   level: string | null;
   discipline: string;
   departmentName: string | null;
   reportsTo: string | null;
   isManagement?: boolean;
   /** Home unit (from the person's department). */
   unitId?: number | null;
   /** False for people outside the Project Delivery unit: no project is normal, so they are never "on the bench". */
   requiresProject?: boolean;
}

export interface SheetAssignment {
   userId: number;
   projectName: string;
   projectRole: string | null;
   teamLead: string | null;
   developmentManager: string | null;
   allocationPercentage: number;
   startDate: Date;
   plannedReleaseDate: Date | null;
   /** The unit the project belongs to. */
   projectUnitId?: number | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 01-Oct-2026: unambiguous in every spreadsheet locale. */
export function sheetDate(date: Date | null): string {
   if (!date) return "";
   return `${String(date.getUTCDate()).padStart(2, "0")}-${MONTHS[date.getUTCMonth()]}-${date.getUTCFullYear()}`;
}

/** One row per person per current project; people on no project get a single Bench row. */
export function buildAllocationSheet(people: SheetPerson[], assignments: SheetAssignment[], includeLevel: boolean): { headers: string[]; rows: (string | number)[][] } {
   const headers = ["Employee", "Job title", "Discipline", "Department", "Reports to", "Project", "Project role", "Team Lead", "Development Manager", "Allocation %", "Start date", "Planned release", "Status"];
   if (includeLevel) headers.splice(2, 0, "Level");

   const rows: (string | number)[][] = [];
   for (const person of people) {
      const mine = assignments.filter((a) => a.userId === person.userId);
      const lead = [person.fullName, person.jobTitle ?? ""];
      const org = [person.discipline, person.departmentName ?? "", person.reportsTo ?? ""];
      const withLevel = (cells: (string | number)[]) => {
         if (includeLevel) cells.splice(2, 0, person.level ?? "");
         return cells;
      };
      if (mine.length === 0) {
         rows.push(withLevel(person.requiresProject === false
            ? [...lead, ...org, "No project needed", "", "", "", 0, "", "", "No project needed"]
            : [...lead, ...org, "Bench", "", "", "", 0, "", "", "On bench"]));
         continue;
      }
      for (const a of mine) {
         rows.push(withLevel([...lead, ...org, a.projectName, a.projectRole ?? "", a.teamLead ?? "", a.developmentManager ?? "", a.allocationPercentage, sheetDate(a.startDate), sheetDate(a.plannedReleaseDate), a.plannedReleaseDate ? "Leaving" : "Active"]));
      }
   }
   return { headers, rows };
}

export interface WorkbookSheet {
   name: string;
   headers: string[];
   rows: (string | number)[][];
   /** Plain-text lines written under the table (for example who is shared with another unit). */
   notes?: string[];
}

/** Excel tab names: max 31 chars, no []:*?/\\, unique ignoring case. */
export function sheetName(raw: string, used: Set<string>): string {
   const base = (raw.replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || "Sheet").slice(0, 31);
   let name = base;
   for (let n = 2; used.has(name.toLowerCase()); n++) {
      const suffix = ` (${n})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
   }
   used.add(name.toLowerCase());
   return name;
}

/** Management sheet first, then one sheet per project, then Bench for people on no project. Management people appear only on their own sheet. */
export function buildWorkbookSheets(people: SheetPerson[], assignments: SheetAssignment[], includeLevel: boolean): WorkbookSheet[] {
   const used = new Set<string>();
   const sheets: WorkbookSheet[] = [];
   const byName = (a: SheetPerson, b: SheetPerson) => a.fullName.localeCompare(b.fullName);
   const dropProject = (sheet: { headers: string[]; rows: (string | number)[][] }) => {
      const at = sheet.headers.indexOf("Project");
      return { headers: sheet.headers.filter((_, i) => i !== at), rows: sheet.rows.map((row) => row.filter((_, i) => i !== at)) };
   };

   const management = people.filter((p) => p.isManagement).sort(byName);
   const staff = people.filter((p) => !p.isManagement).sort(byName);
   if (management.length > 0) sheets.push({ name: sheetName("Management", used), ...buildAllocationSheet(management, assignments, includeLevel) });

   const projects = [...new Set(assignments.filter((a) => staff.some((p) => p.userId === a.userId)).map((a) => a.projectName))].sort((a, b) => a.localeCompare(b));
   for (const project of projects) {
      const mine = assignments.filter((a) => a.projectName === project);
      const onProject = staff.filter((p) => mine.some((a) => a.userId === p.userId));
      sheets.push({ name: sheetName(project, used), ...dropProject(buildAllocationSheet(onProject, mine, includeLevel)) });
   }

   const idle = staff.filter((p) => !assignments.some((a) => a.userId === p.userId));
   const bench = idle.filter((p) => p.requiresProject !== false);
   if (bench.length > 0) sheets.push({ name: sheetName("Bench", used), ...dropProject(buildAllocationSheet(bench, [], includeLevel)) });
   // People outside the Project Delivery unit with no project are not bench; they keep their own tab so nobody drops out of the workbook.
   const noProjectNeeded = idle.filter((p) => p.requiresProject === false);
   if (noProjectNeeded.length > 0) sheets.push({ name: sheetName("No project needed", used), ...dropProject(buildAllocationSheet(noProjectNeeded, [], includeLevel)) });
   return sheets;
}

export interface SheetUnit {
   id: number;
   name: string;
   head: string | null;
}

/**
 * Unit-wise workbook: a Summary sheet, one sheet per unit, then Bench. A unit sheet lists the people on that unit's
 * projects (one row per person per project) plus its own people who are on the bench. People who work in more than one
 * unit appear on each unit's sheet with only that unit's share, and a note names who is shared.
 * `scopeUnitId` limits the workbook to one unit; null means every unit.
 */
export function buildUnitWorkbookSheets(units: SheetUnit[], people: SheetPerson[], assignments: SheetAssignment[], includeLevel: boolean, scopeUnitId: number | null): WorkbookSheet[] {
   const used = new Set<string>();
   const sheets: WorkbookSheet[] = [];
   const byName = (a: SheetPerson, b: SheetPerson) => a.fullName.localeCompare(b.fullName);
   const unitName = new Map(units.map((u) => [u.id, u.name] as const));
   const assignedAnywhere = new Set(assignments.map((a) => a.userId));
   const selected = units.filter((u) => scopeUnitId === null || u.id === scopeUnitId);

   const stats = selected.map((unit) => {
      const unitAssignments = assignments.filter((a) => a.projectUnitId === unit.id);
      const home = people.filter((p) => p.unitId === unit.id);
      const members = new Set<number>([...home.map((p) => p.userId), ...unitAssignments.map((a) => a.userId)]);
      const allocated = unitAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0);
      const totals = new Map<number, number>();
      for (const a of assignments) totals.set(a.userId, (totals.get(a.userId) ?? 0) + a.allocationPercentage);
      return {
         unit,
         unitAssignments,
         home,
         people: members.size,
         projects: new Set(unitAssignments.map((a) => a.projectName)).size,
         percent: members.size === 0 ? 0 : Math.round(allocated / members.size),
         bench: home.filter((p) => !assignedAnywhere.has(p.userId) && p.requiresProject !== false).length,
         over: [...members].filter((id) => (totals.get(id) ?? 0) > 100).length,
      };
   });

   const summaryRows: (string | number)[][] = stats.map((s) => [s.unit.name, s.unit.head ?? "Not set", s.people, s.projects, `${s.percent}%`, s.bench, s.over]);
   if (stats.length > 1) {
      const everyone = new Set(stats.flatMap((s) => [...s.home.map((p) => p.userId), ...s.unitAssignments.map((a) => a.userId)]));
      const total = stats.reduce((sum, s) => sum + s.percent * s.people, 0);
      summaryRows.push(["All units", "", everyone.size, stats.reduce((sum, s) => sum + s.projects, 0), `${everyone.size === 0 ? 0 : Math.round(total / stats.reduce((sum, s) => sum + s.people, 0))}%`, stats.reduce((sum, s) => sum + s.bench, 0), stats.reduce((sum, s) => sum + s.over, 0)]);
   }
   sheets.push({ name: sheetName("Summary", used), headers: ["Unit", "Head", "People", "Projects", "Allocated %", "On bench", "Over-allocated"], rows: summaryRows });

   for (const s of stats) {
      const onProjects = people.filter((p) => s.unitAssignments.some((a) => a.userId === p.userId)).sort(byName);
      const table = buildAllocationSheet(onProjects, s.unitAssignments, includeLevel);
      const benchHome = s.home.filter((p) => !assignedAnywhere.has(p.userId)).sort(byName);
      if (benchHome.length > 0) table.rows.push(...buildAllocationSheet(benchHome, [], includeLevel).rows);
      const notes: string[] = [];
      for (const person of onProjects) {
         const elsewhere = new Map<string, number>();
         for (const a of assignments) {
            if (a.userId !== person.userId || a.projectUnitId === s.unit.id) continue;
            const name = a.projectUnitId != null ? unitName.get(a.projectUnitId) ?? "another unit" : "no unit";
            elsewhere.set(name, (elsewhere.get(name) ?? 0) + a.allocationPercentage);
         }
         if (elsewhere.size > 0) notes.push(`${person.fullName} also works in ${[...elsewhere].map(([name, pct]) => `${name} (${pct}%)`).join(", ")}.`);
      }
      if (table.rows.length === 0) notes.push("No people or projects in this unit yet.");
      sheets.push({ name: sheetName(s.unit.name, used), ...table, notes });
   }

   const bench = people.filter((p) => !assignedAnywhere.has(p.userId) && p.requiresProject !== false && (scopeUnitId === null || p.unitId === scopeUnitId)).sort(byName);
   if (bench.length > 0) {
      const headers = ["Employee", "Job title", "Discipline", "Department", "Unit", "Reports to"];
      if (includeLevel) headers.splice(2, 0, "Level");
      const rows = bench.map((p) => {
         const cells: (string | number)[] = [p.fullName, p.jobTitle ?? "", p.discipline, p.departmentName ?? "", p.unitId != null ? unitName.get(p.unitId) ?? "" : "", p.reportsTo ?? ""];
         if (includeLevel) cells.splice(2, 0, p.level ?? "");
         return cells;
      });
      sheets.push({ name: sheetName("Bench", used), headers, rows, notes: ["Everyone on the bench, with their home unit. People outside Project Delivery are not expected to be on a project, so they are not listed here."] });
   }
   return sheets;
}

/** Group resources by their home department while keeping all of their project contributions. */
export function buildDepartmentWorkbookSheets(people: SheetPerson[], assignments: SheetAssignment[], includeLevel: boolean): WorkbookSheet[] {
   const used = new Set<string>(["summary"]);
   const summary: (string | number)[][] = [];
   const groups: WorkbookSheet[] = [];
   const departments = [...new Set(people.map((person) => person.departmentName ?? "Department required"))].sort();
   for (const department of departments) {
      const members = people.filter((person) => (person.departmentName ?? "Department required") === department);
      const ids = new Set(members.map((person) => person.userId));
      const contributions = assignments.filter((assignment) => ids.has(assignment.userId));
      const allocatedIds = new Set(contributions.filter((assignment) => assignment.allocationPercentage > 0).map((assignment) => assignment.userId));
      const allocation = contributions.reduce((sum, assignment) => sum + assignment.allocationPercentage, 0);
      summary.push([department, members.length, allocatedIds.size, new Set(contributions.map((assignment) => assignment.projectName)).size, members.length ? Math.round(allocation / members.length) : 0]);
      groups.push({ name: sheetName(department, used), ...buildAllocationSheet(members, contributions, includeLevel) });
   }
   return [{ name: "Summary", headers: ["Department", "People", "Allocated people", "Projects", "Allocated %"], rows: summary }, ...groups];
}
