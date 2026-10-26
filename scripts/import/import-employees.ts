/**
 * Imports the HR employee sheet ("Emp Data") into XOne.
 *
 *   DRY RUN (default, writes nothing, prints a report):
 *     EMP_FILE="/path/Emp Data ._.xlsx" npx tsx --conditions react-server scripts/import/import-employees.ts
 *
 *   APPLY (creates/updates people):
 *     ... APPLY=yes CREDENTIALS_FILE=/path/new-users.csv npx tsx --conditions react-server scripts/import/import-employees.ts
 *
 * What it does (decided with the owner):
 *   - Excel "Department" column = XOne Unit; Excel "Team / Job Group" column = XOne Department.
 *   - Existing people (matched by employee no., else exact name, else the NAME_ALIASES below) are OVERWRITTEN:
 *     full name, job title, department, employee no., employment type, grade, joining date. Their level (role), manager,
 *     username, password and admin access are never touched.
 *   - New people are created with a generated username and temporary password (written to CREDENTIALS_FILE
 *     only, never printed). Their level comes from DESIGNATION_ROLE below.
 *   - Reporting lines ("Reports To") and blood group are ignored.
 *   - People already in XOne but absent from the sheet are left alone and listed.
 *
 * A hosted (non-localhost) database is refused unless ALLOW_HOSTED=yes is also set.
 */
import fs from "node:fs";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import { prisma } from "../../src/lib/prisma";
import { generateTempPassword, suggestUsername } from "../../src/lib/userImport";
import { isValidGrade, joiningDateInputValue, normalizeEmployeeNo, normalizeGrade, parseEmploymentType, type EmploymentTypeValue } from "../../src/lib/employeeRecord";

const FILE = process.env.EMP_FILE ?? "";
const APPLY = process.env.APPLY === "yes";
const ALLOW_HOSTED = process.env.ALLOW_HOSTED === "yes";
const UNPIN_ROLE_DEPARTMENTS = process.env.UNPIN_ROLE_DEPARTMENTS === "yes";
const CREDENTIALS_FILE = process.env.CREDENTIALS_FILE ?? "";
const REPORT_FILE = process.env.REPORT_FILE ?? "";

/** Excel "Department" -> Unit name (they are the same five names, trimmed). */
const UNIT_NAMES = ["Project Delivery", "Shared Services", "Sales", "Managed Services", "Management"];

/** Excel "Team / Job Group" -> the Unit its XOne Department belongs to. */
const TEAM_UNIT: Record<string, string> = {
  "Project Delivery": "Project Delivery",
  "Managed Services": "Managed Services",
  Management: "Management",
  Sales: "Sales",
  Support: "Shared Services",
  Marketing: "Shared Services",
  "Human Resource": "Shared Services",
};

/** Sheet names that are longer/shorter than the name already in XOne. Everything else must match exactly. */
const NAME_ALIASES: Record<string, string> = {
  "azan rasheed khan": "azan rasheed",
  "muhammad shameer abrar": "muhammad shameer",
  "muhammad yaseen khan": "muhammad yaseen",
  "muhammad bilal ansari": "bilal ansari",
  "syed sarim": "sarim ahmed",
  "farhan siddiqui": "farhan siddique",
};

interface NewRole {
  top: boolean;
}
/** Levels that do not exist yet. Proposed; created only on APPLY. */
const NEW_ROLES: Record<string, NewRole> = {
  CEO: { top: true },
  CTO: { top: true },
  "Executive Director": { top: true },
  "Head of Managed Services": { top: false },
  HR: { top: false },
  "Finance & Accounts": { top: false },
  Operations: { top: false },
  Marketing: { top: false },
  Sales: { top: false },
  Intern: { top: false },
};

/** Designation (lower-case, trimmed) -> level name. Used for NEW people only; existing people keep their level. */
const DESIGNATION_ROLE: Record<string, string> = {
  "software engineer": "Developer",
  "associate software engineer": "Developer",
  "senior software engineer": "Developer",
  "senior ios developer": "Developer",
  "tech lead": "Team Lead",
  "technical lead": "Team Lead",
  "team lead": "Team Lead",
  "dev manager": "Development Manager",
  "project manager": "Project Manager",
  "technical project manager": "Project Manager",
  "project coordinator": "Project Coordinator",
  "engineering coordinator": "Project Coordinator",
  "scrum master": "Project Coordinator",
  "business analyst": "Business Analyst",
  "infrastructure engineer": "Infrastructure Engineer",
  "sqa engineer": "SQA Engineer",
  "associate sqa engineer": "SQA Engineer",
  "manager qa": "SQA Engineer",
  "ui/ux designer": "Exp Designer",
  "senior product designer": "Exp Designer",
  "digital experience manager": "Exp Designer",
  animator: "Exp Designer",
  "head of digital banking": "Digital Banking Specialist",
  "head of digital delivery": "Delivery Head",
  "head of architecture & delivery": "Head of Delivery",
  "regional head of delivery": "Regional Manager",
  "head of projects": "Head of Projects",
  "head of program management": "Head of Program",
  "global head of pmo": "Head of PMO",
  "chief digital officer": "Chief Digital Officer",
  ceo: "CEO",
  cto: "CTO",
  "executive director": "Executive Director",
  "head of managed services": "Head of Managed Services",
  "senior hr manager": "HR",
  "hr generalist": "HR",
  "hr executive": "HR",
  "accounts executive": "Finance & Accounts",
  "senior finance manager": "Finance & Accounts",
  "admin & operations manager": "Operations",
  "assistant operations manager": "Operations",
  "manager operations": "Operations",
  "digital marketing executive": "Marketing",
  "marketing consultant": "Marketing",
  "business development manager": "Sales",
  "commercial manager": "Sales",
  "sales director - dubai": "Sales",
  "client success manager": "Sales",
  intern: "Intern",
};

const collapse = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const nameKey = (value: unknown) => collapse(value).toLowerCase().replace(/\./g, " ").replace(/\s+/g, " ").trim();
const cellValue = (cell: unknown): unknown => {
  if (cell && typeof cell === "object") {
    const c = cell as { text?: string; result?: unknown };
    if (c.text !== undefined) return c.text;
    if (c.result !== undefined) return c.result;
  }
  return cell;
};
/** Excel dates arrive as JS Dates at local-midnight or UTC-midnight; +12h then reading UTC parts gives the right calendar day either way. */
function toCalendarDay(value: unknown): Date | null {
  const date = value instanceof Date ? value : typeof value === "string" && value.trim() ? new Date(value.trim()) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const shifted = new Date(date.getTime() + 12 * 3600 * 1000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}
const tidyTitle = (value: string) => collapse(value).replace(/\bi[oO]s\b/g, "iOS");

interface Row {
  line: number;
  employeeNo: string;
  name: string;
  designation: string;
  grade: string | null;
  employmentType: EmploymentTypeValue | null;
  joiningDate: Date | null;
  team: string;
  unit: string;
}

async function readSheet(): Promise<{ rows: Row[]; problems: string[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  const ws = wb.worksheets[0];
  const rows: Row[] = [];
  const problems: string[] = [];
  let headerRow = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r += 1) {
    if (String(cellValue(ws.getRow(r).getCell(2).value) ?? "").trim().toLowerCase().startsWith("e.no")) { headerRow = r; break; }
  }
  if (!headerRow) throw new Error("Could not find the header row (expected an 'E.No.' column in the second column).");
  const seenNo = new Set<string>();
  for (let r = headerRow + 1; r <= ws.rowCount; r += 1) {
    const get = (c: number) => cellValue(ws.getRow(r).getCell(c).value);
    const name = collapse(get(3));
    const employeeNo = normalizeEmployeeNo(get(2));
    if (!name && !employeeNo) continue; // blank or whitespace-only row
    if (!name || !employeeNo) { problems.push(`Row ${r}: missing ${!name ? "name" : "employee no."} - skipped.`); continue; }
    if (seenNo.has(employeeNo)) { problems.push(`Row ${r}: duplicate employee no. ${employeeNo} - skipped.`); continue; }
    seenNo.add(employeeNo);
    const grade = normalizeGrade(get(5));
    if (!isValidGrade(grade)) problems.push(`Row ${r}: grade "${grade}" is not L1-L20 - grade left empty.`);
    const typeRaw = collapse(get(6));
    const employmentType = parseEmploymentType(typeRaw);
    if (typeRaw && !employmentType) problems.push(`Row ${r}: unknown employment type "${typeRaw}".`);
    const team = collapse(get(7));
    const unit = collapse(get(8));
    const joiningDate = toCalendarDay(get(9));
    if (!joiningDate) problems.push(`Row ${r} (${name}): missing or unreadable joining date - left empty.`);
    else if (joiningDate.getTime() > Date.now()) problems.push(`Row ${r} (${name}): joining date ${joiningDateInputValue(joiningDate)} is in the future.`);
    if (!TEAM_UNIT[team]) problems.push(`Row ${r} (${name}): unknown team "${team}".`);
    if (!UNIT_NAMES.includes(unit)) problems.push(`Row ${r} (${name}): unknown department/unit "${unit}".`);
    rows.push({ line: r, employeeNo, name, designation: tidyTitle(String(get(4) ?? "")), grade: isValidGrade(grade) ? grade : null, employmentType, joiningDate, team, unit });
  }
  return { rows, problems };
}

async function main() {
  if (!FILE) throw new Error('Set EMP_FILE to the path of the employee workbook.');
  const url = new URL(process.env.DATABASE_URL ?? "mysql://x@unset/unset");
  const hosted = !["localhost", "127.0.0.1"].includes(url.hostname);
  console.log(`Database: ${url.hostname}/${url.pathname.slice(1)}  |  mode: ${APPLY ? "APPLY (writes)" : "DRY RUN (writes nothing)"}`);
  if (hosted && !ALLOW_HOSTED) throw new Error("Refusing to run against a hosted database. Set ALLOW_HOSTED=yes only if you mean it.");
  if (APPLY && !CREDENTIALS_FILE) throw new Error("APPLY needs CREDENTIALS_FILE (where the new users' temporary passwords are written).");

  const { rows, problems } = await readSheet();
  const [users, roles, departments, units] = await Promise.all([
    prisma.user.findMany({ select: { id: true, fullName: true, username: true, isSuperAdmin: true, roleId: true, departmentId: true, jobTitle: true, employeeNo: true, employmentType: true, grade: true, joiningDate: true, isActive: true } }),
    prisma.role.findMany({ select: { id: true, name: true, departmentId: true } }),
    prisma.department.findMany({ select: { id: true, name: true, unitId: true } }),
    prisma.unit.findMany({ select: { id: true, name: true } }),
  ]);
  const unitByName = new Map(units.map((u) => [u.name, u]));
  const roleByName = new Map(roles.map((r) => [r.name, r]));
  const deptByName = new Map(departments.map((d) => [d.name, d]));
  for (const name of UNIT_NAMES) if (!unitByName.has(name)) throw new Error(`Unit "${name}" is missing - run the Units migration first.`);

  // ---- match sheet rows to existing users
  const candidates = users.filter((u) => !u.isSuperAdmin);
  const byNo = new Map(candidates.filter((u) => u.employeeNo).map((u) => [u.employeeNo!, u]));
  const byName = new Map<string, typeof candidates>();
  for (const u of candidates) byName.set(nameKey(u.fullName), [...(byName.get(nameKey(u.fullName)) ?? []), u]);
  const matchedIds = new Set<number>();
  const ambiguous: string[] = [];
  const plan: { row: Row; user: (typeof users)[number] | null; how: string }[] = [];
  for (const row of rows) {
    let user = byNo.get(row.employeeNo) ?? null;
    let how = user ? "employee no." : "";
    if (!user) {
      const key = nameKey(row.name);
      const hits = byName.get(key) ?? [];
      if (hits.length > 1) { ambiguous.push(`${row.name} (${row.employeeNo}) matches ${hits.length} existing people - skipped.`); continue; }
      if (hits.length === 1) { user = hits[0]; how = "exact name"; }
      else if (NAME_ALIASES[key]) {
        const alias = byName.get(NAME_ALIASES[key]) ?? [];
        if (alias.length === 1) { user = alias[0]; how = "name variant"; }
      }
    }
    if (user && matchedIds.has(user.id)) { ambiguous.push(`${row.name} (${row.employeeNo}) matches ${user.fullName}, who is already matched to another row - skipped.`); continue; }
    if (user) matchedIds.add(user.id);
    plan.push({ row, user, how });
  }

  // ---- departments and units
  const deptNeeds = [...new Set(rows.map((r) => r.team))].filter((t) => TEAM_UNIT[t]);
  const deptCreate = deptNeeds.filter((t) => !deptByName.has(t));
  const deptUnitMove = deptNeeds
    .filter((t) => deptByName.has(t))
    .map((t) => ({ name: t, from: units.find((u) => u.id === deptByName.get(t)!.unitId)?.name ?? "(none)", to: TEAM_UNIT[t] }))
    .filter((m) => m.from !== m.to);

  // ---- levels for new people
  const roleUse = new Map<string, { count: number; source: string }>();
  const unmapped: string[] = [];
  const newPeople = plan.filter((p) => !p.user);
  for (const p of newPeople) {
    const roleName = DESIGNATION_ROLE[p.row.designation.toLowerCase()];
    if (!roleName) { unmapped.push(`${p.row.name} (${p.row.designation || "no designation"})`); continue; }
    const source = roleByName.has(roleName) ? "existing level" : NEW_ROLES[roleName] ? `NEW level${NEW_ROLES[roleName].top ? " (top of hierarchy)" : ""}` : "UNKNOWN";
    const key = `${p.row.designation}  ->  ${roleName}`;
    roleUse.set(key, { count: (roleUse.get(key)?.count ?? 0) + 1, source });
  }
  const rolesToCreate = [...new Set([...roleUse.keys()].map((k) => k.split("  ->  ")[1]))].filter((n) => !roleByName.has(n));

  // ---- department vs level-pin conflicts for matched people
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const pinConflicts = plan.filter((p) => {
    if (!p.user || p.user.roleId == null) return false;
    const pinned = roleById.get(p.user.roleId)?.departmentId;
    const target = deptByName.get(p.row.team)?.id;
    return pinned != null && target !== undefined && pinned !== target;
  });
  const pinnedRoles = new Set(pinConflicts.map((p) => roleById.get(p.user!.roleId!)!.name));

  // ---- report
  const matched = plan.filter((p) => p.user);
  const changes = { fullName: 0, jobTitle: 0, department: 0, employeeNo: 0, employmentType: 0, grade: 0, joiningDate: 0 };
  for (const { row, user } of matched) {
    if (!user) continue;
    if (user.fullName !== row.name) changes.fullName += 1;
    if ((user.jobTitle ?? "") !== row.designation) changes.jobTitle += 1;
    const targetDept = deptByName.get(row.team)?.id ?? null;
    if (user.departmentId !== targetDept) changes.department += 1;
    if (user.employeeNo !== row.employeeNo) changes.employeeNo += 1;
    if ((user.employmentType ?? null) !== row.employmentType) changes.employmentType += 1;
    if ((user.grade ?? null) !== row.grade) changes.grade += 1;
    if (joiningDateInputValue(user.joiningDate) !== joiningDateInputValue(row.joiningDate)) changes.joiningDate += 1;
  }
  const absent = candidates.filter((u) => !matchedIds.has(u.id) && u.username !== "hr");

  console.log(`\nSheet: ${rows.length} employees read.`);
  console.log(`Existing people matched: ${matched.length}  (by employee no. ${matched.filter((m) => m.how === "employee no.").length}, exact name ${matched.filter((m) => m.how === "exact name").length}, name variant ${matched.filter((m) => m.how === "name variant").length})`);
  console.log(`New people to create: ${newPeople.length}`);
  console.log("\nOverwrites on existing people (count of people whose value would change):");
  console.table(changes);
  console.log(`Departments to create: ${deptCreate.join(", ") || "none"}`);
  console.log(`Departments whose Unit changes: ${deptUnitMove.map((m) => `${m.name}: ${m.from} -> ${m.to}`).join("; ") || "none"}`);
  console.log(`\nLevels for NEW people (designation -> level):`);
  console.log([...roleUse.entries()].sort().map(([k, v]) => `  ${k}  x${v.count}  [${v.source}]`).join("\n") || "  none");
  console.log(`New levels that would be created: ${rolesToCreate.join(", ") || "none"}`);
  if (unmapped.length) console.log(`\nNo level mapping for: ${unmapped.join("; ")}`);
  console.log(`\nDepartment pinned by level (existing people whose sheet department differs from their level's department): ${pinConflicts.length}`);
  if (pinConflicts.length) console.log(`  Levels involved: ${[...pinnedRoles].join(", ")}  ->  ${UNPIN_ROLE_DEPARTMENTS ? "these levels will be UNPINNED from any department" : "NOT unpinned (set UNPIN_ROLE_DEPARTMENTS=yes to let the sheet decide)"}`);
  console.log(`\nIn XOne but not in the sheet (left untouched): ${absent.length}`);
  for (const u of absent) console.log(`  - ${u.fullName} (${u.username}, id ${u.id})`);
  if (ambiguous.length) console.log(`\nAmbiguous matches:\n  ${ambiguous.join("\n  ")}`);
  if (problems.length) console.log(`\nSheet problems:\n  ${problems.join("\n  ")}`);

  if (REPORT_FILE) {
    const lines = ["row,employee_no,name,action,matched_with,designation,team,unit,grade,employment_type,joining_date"];
    for (const { row, user, how } of plan) lines.push([row.line, row.employeeNo, `"${row.name}"`, user ? "update" : "create", user ? `"${user.fullName} (${how})"` : "", `"${row.designation}"`, row.team, row.unit, row.grade ?? "", row.employmentType ?? "", joiningDateInputValue(row.joiningDate)].join(","));
    fs.writeFileSync(REPORT_FILE, lines.join("\n"));
    console.log(`\nPer-person report written to ${REPORT_FILE}`);
  }

  if (!APPLY) { console.log("\nDry run complete. Nothing was written."); return; }
  if (unmapped.length) throw new Error("Some new people have no level mapping. Fix DESIGNATION_ROLE first.");

  // ---- apply
  const taken = new Set(users.map((u) => u.username));
  const created: { name: string; username: string; password: string; employeeNo: string }[] = [];
  const hashes = new Map<string, string>();
  const passwords = new Map<string, string>();
  for (const p of newPeople) {
    const password = generateTempPassword();
    passwords.set(p.row.employeeNo, password);
    hashes.set(p.row.employeeNo, await bcrypt.hash(password, 12));
  }

  await prisma.$transaction(async (tx) => {
    for (const name of deptCreate) await tx.department.create({ data: { name, unitId: unitByName.get(TEAM_UNIT[name])!.id } });
    for (const team of deptNeeds) await tx.department.updateMany({ where: { name: team }, data: { unitId: unitByName.get(TEAM_UNIT[team])!.id } });
    if (UNPIN_ROLE_DEPARTMENTS) for (const name of pinnedRoles) await tx.role.update({ where: { name }, data: { departmentId: null } });
    for (const name of rolesToCreate) await tx.role.create({ data: { name, isTopOfHierarchy: NEW_ROLES[name].top, warningPolicyApplies: false, notificationsEnabled: true } });

    const depts = new Map((await tx.department.findMany({ select: { id: true, name: true } })).map((d) => [d.name, d.id]));
    const roleIds = new Map((await tx.role.findMany({ select: { id: true, name: true } })).map((r) => [r.name, r.id]));

    for (const { row, user } of plan) {
      const common = { employeeNo: row.employeeNo, employmentType: row.employmentType, grade: row.grade, joiningDate: row.joiningDate, jobTitle: row.designation || null, departmentId: depts.get(row.team) ?? null };
      if (user) {
        await tx.user.update({ where: { id: user.id }, data: { ...common, fullName: row.name } });
      } else {
        const username = suggestUsername(row.name, taken);
        taken.add(username);
        await tx.user.create({
          data: { ...common, fullName: row.name, username, passwordHash: hashes.get(row.employeeNo)!, roleId: roleIds.get(DESIGNATION_ROLE[row.designation.toLowerCase()])!, isAdmin: false },
        });
        created.push({ name: row.name, username, password: passwords.get(row.employeeNo)!, employeeNo: row.employeeNo });
      }
    }
  }, { timeout: 120000, maxWait: 30000 });

  fs.writeFileSync(CREDENTIALS_FILE, ["employee_no,name,username,temporary_password", ...created.map((c) => `${c.employeeNo},"${c.name}",${c.username},${c.password}`)].join("\n"), { mode: 0o600 });
  console.log(`\nApplied. Updated ${matched.length} people, created ${created.length}. Temporary passwords written to ${CREDENTIALS_FILE} (keep it private, delete after handing out).`);
}

main().finally(() => prisma.$disconnect());
