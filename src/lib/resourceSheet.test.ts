import { describe, expect, it } from "vitest";
import { buildAllocationSheet, buildWorkbookSheets, buildDepartmentWorkbookSheets, sheetDate, sheetName, type SheetAssignment, type SheetPerson, buildUnitWorkbookSheets } from "./resourceSheet";

const person = (userId: number, fullName: string): SheetPerson => ({ userId, fullName, jobTitle: "Developer", level: "Senior", discipline: "Engineering", departmentName: "Delivery", reportsTo: "Ali" });
const assignment = (userId: number, projectName: string, pct: number, release: Date | null = null): SheetAssignment => ({ userId, projectName, projectRole: "Backend", teamLead: "Saim", developmentManager: "Ali", allocationPercentage: pct, startDate: new Date("2026-09-28T00:00:00Z"), plannedReleaseDate: release });

describe("department workbooks", () => {
   it("keeps shared-project contributions under each person's home department", () => {
      const sheets = buildDepartmentWorkbookSheets([person(1, "Ali"), { ...person(2, "Sara"), departmentName: "Quality" }], [assignment(1, "Apollo", 60), assignment(1, "Atlas", 40), assignment(2, "Apollo", 100)], false);
      expect(sheets.map((sheet) => sheet.name)).toEqual(["Summary", "Delivery", "Quality"]);
      expect(sheets[0].rows).toEqual([["Delivery", 1, 1, 2, 100], ["Quality", 1, 1, 1, 100]]);
      expect(sheets[1].rows).toHaveLength(2);
      expect(sheets[2].rows).toHaveLength(1);
      expect(sheets[1].rows.every((row) => row[0] === "Ali")).toBe(true);
   });
   it("retains unallocated people and avoids a department named Summary colliding with the summary sheet", () => {
      const sheets = buildDepartmentWorkbookSheets([{ ...person(1, "Ali"), departmentName: "Summary" }], [], true);
      expect(new Set(sheets.map((sheet) => sheet.name)).size).toBe(2);
      expect(sheets[1].rows).toHaveLength(1);
      expect(sheets[1].headers).toContain("Level");
   });
});

describe("sheetDate", () => {
   it("formats as DD-Mon-YYYY and blanks null", () => {
      expect(sheetDate(new Date("2026-10-01T00:00:00Z"))).toBe("01-Oct-2026");
      expect(sheetDate(null)).toBe("");
   });
});

describe("buildAllocationSheet", () => {
   it("writes one row per person per project", () => {
      const { rows } = buildAllocationSheet([person(1, "Talha")], [assignment(1, "Artea", 60), assignment(1, "BPM", 40)], false);
      expect(rows).toHaveLength(2);
      expect(rows.map((r) => [r[5], r[9]])).toEqual([["Artea", 60], ["BPM", 40]]);
   });

   it("gives a person on no project a single Bench row", () => {
      const { rows } = buildAllocationSheet([person(2, "Areeba")], [], false);
      expect(rows).toHaveLength(1);
      expect(rows[0][5]).toBe("Bench");
      expect(rows[0][9]).toBe(0);
      expect(rows[0][12]).toBe("On bench");
   });

   it("marks assignments with a release date as Leaving", () => {
      const { rows } = buildAllocationSheet([person(1, "Talha")], [assignment(1, "Artea", 100, new Date("2026-12-31T00:00:00Z"))], false);
      expect(rows[0][11]).toBe("31-Dec-2026");
      expect(rows[0][12]).toBe("Leaving");
   });

   it("adds the Level column only when allowed", () => {
      const without = buildAllocationSheet([person(1, "Talha")], [assignment(1, "Artea", 100)], false);
      const withLevel = buildAllocationSheet([person(1, "Talha")], [assignment(1, "Artea", 100)], true);
      expect(without.headers).not.toContain("Level");
      expect(withLevel.headers[2]).toBe("Level");
      expect(withLevel.rows[0][2]).toBe("Senior");
      expect(withLevel.rows[0]).toHaveLength(withLevel.headers.length);
      expect(without.rows[0]).toHaveLength(without.headers.length);
   });
});

describe("sheetName", () => {
   it("strips illegal characters, caps at 31 and keeps names unique", () => {
      const used = new Set<string>();
      expect(sheetName("Core/Banking: [v2]?", used)).toBe("Core Banking v2");
      expect(sheetName("core banking v2", used)).toBe("core banking v2 (2)");
      expect(sheetName("x".repeat(40), used)).toHaveLength(31);
   });
});

describe("buildWorkbookSheets", () => {
   const mgr: SheetPerson = { ...person(9, "Zeeshan"), isManagement: true };
   const sheets = buildWorkbookSheets([person(1, "Talha"), person(2, "Areeba"), person(3, "Bilal"), mgr], [assignment(1, "Artea", 60), assignment(1, "BPM", 40), assignment(2, "Artea", 100), assignment(9, "Artea", 20)], false);

   it("orders Management, then projects A-Z, then Bench", () => {
      expect(sheets.map((s) => s.name)).toEqual(["Management", "Artea", "BPM", "Bench"]);
   });

   it("keeps management people off project sheets", () => {
      expect(sheets[0].rows.map((r) => r[0])).toEqual(["Zeeshan"]);
      expect(sheets[1].rows.map((r) => r[0])).toEqual(["Areeba", "Talha"]);
   });

   it("drops the Project column from project and bench sheets only", () => {
      expect(sheets[0].headers).toContain("Project");
      expect(sheets[1].headers).not.toContain("Project");
      expect(sheets[3].rows.map((r) => r[0])).toEqual(["Bilal"]);
   });

   it("omits Management and Bench sheets when empty", () => {
      const only = buildWorkbookSheets([person(1, "Talha")], [assignment(1, "Artea", 100)], false);
      expect(only.map((s) => s.name)).toEqual(["Artea"]);
   });
});

describe("buildUnitWorkbookSheets", () => {
   const units = [{ id: 1, name: "Project Delivery", head: "Raheel" }, { id: 4, name: "Managed Services", head: null }];
   const person = (userId: number, fullName: string, unitId: number | null) => ({ userId, fullName, jobTitle: "Dev", level: null, discipline: "Engineering", departmentName: "Dept", reportsTo: null, unitId });
   const assignment = (userId: number, projectName: string, projectUnitId: number, allocationPercentage: number) => ({ userId, projectName, projectRole: null, teamLead: null, developmentManager: null, allocationPercentage, startDate: new Date("2026-08-01"), plannedReleaseDate: null, projectUnitId });
   const people = [person(1, "Ana", 1), person(2, "Ben", 1), person(3, "Cy", 4)];
   const assignments = [assignment(1, "Artea", 1, 60), assignment(1, "Support", 4, 40), assignment(3, "Support", 4, 100)];

   it("builds Summary, one sheet per unit, then Bench", () => {
      const sheets = buildUnitWorkbookSheets(units, people, assignments, false, null);
      expect(sheets.map((s) => s.name)).toEqual(["Summary", "Project Delivery", "Managed Services", "Bench"]);
   });

   it("summarises each unit and totals them", () => {
      const summary = buildUnitWorkbookSheets(units, people, assignments, false, null)[0];
      expect(summary.rows[0]).toEqual(["Project Delivery", "Raheel", 2, 1, "30%", 1, 0]);
      expect(summary.rows[1][0]).toBe("Managed Services");
      expect(summary.rows[1][1]).toBe("Not set");
      expect(summary.rows[2][0]).toBe("All units");
   });

   it("lists a shared person on each unit with only that unit's share and a note", () => {
      const [, delivery, managed] = buildUnitWorkbookSheets(units, people, assignments, false, null);
      const allocationIndex = delivery.headers.indexOf("Allocation %");
      expect(delivery.rows.find((r) => r[0] === "Ana")?.[allocationIndex]).toBe(60);
      expect(managed.rows.find((r) => r[0] === "Ana")?.[allocationIndex]).toBe(40);
      expect(delivery.notes).toEqual(["Ana also works in Managed Services (40%)."]);
   });

   it("puts a unit's own bench people on its sheet and on the Bench sheet", () => {
      const sheets = buildUnitWorkbookSheets(units, people, assignments, false, null);
      expect(sheets[1].rows.some((r) => r[0] === "Ben" && r.includes("Bench"))).toBe(true);
      expect(sheets[sheets.length - 1].rows.map((r) => r[0])).toEqual(["Ben"]);
   });

   it("limits the workbook to one unit when asked", () => {
      const sheets = buildUnitWorkbookSheets(units, people, assignments, false, 4);
      expect(sheets.map((s) => s.name)).toEqual(["Summary", "Managed Services"]);
      expect(sheets[0].rows).toHaveLength(1);
   });

   it("explains an empty unit instead of leaving a blank sheet", () => {
      const sheets = buildUnitWorkbookSheets([...units, { id: 5, name: "Sales", head: null }], people, assignments, false, null);
      const sales = sheets.find((s) => s.name === "Sales");
      expect(sales?.rows).toEqual([]);
      expect(sales?.notes).toEqual(["No people or projects in this unit yet."]);
   });
});

describe("people outside the Project Delivery unit", () => {
   const make = (userId: number, fullName: string, requiresProject?: boolean): SheetPerson => ({ userId, fullName, jobTitle: "Staff", level: null, discipline: "Other", departmentName: "Dept", reportsTo: null, ...(requiresProject === undefined ? {} : { requiresProject }) });

   it("labels a project-less person who needs no project instead of calling them bench", () => {
      const sheet = buildAllocationSheet([make(1, "Sara", false), make(2, "Tom", true)], [], false);
      const status = sheet.headers.indexOf("Status");
      expect(sheet.rows.map((row) => row[status])).toEqual(["No project needed", "On bench"]);
   });

   it("keeps them out of the Bench tab but gives them their own tab", () => {
      const sheets = buildWorkbookSheets([make(1, "Sara", false), make(2, "Tom", true)], [], false);
      const names = sheets.map((s) => s.name);
      expect(names).toContain("Bench");
      expect(names).toContain("No project needed");
      expect(sheets.find((s) => s.name === "Bench")?.rows.map((r) => r[0])).toEqual(["Tom"]);
      expect(sheets.find((s) => s.name === "No project needed")?.rows.map((r) => r[0])).toEqual(["Sara"]);
   });
});
