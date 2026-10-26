/**
 * Applies real job titles / leadership structure on top of the already-imported real allocation
 * data (see import-real-allocation.ts): corrects specific people's staff Role, sets real per-project
 * Development Managers, creates ProjectTeams for named Team Leads (and backfills that project's other
 * assignments to them where there's exactly one Team Lead), and moves Zohaib Ghafoor from BPM to CFG.
 *
 * Note: "Head of Delivery" is already Raheel Rehman's role (the app's single top-of-hierarchy staff
 * Role — required to be unique). Munawar Hussain is also titled "Head Of Delivery" in reality but
 * gets the role name "Delivery Head" here to avoid the collision — flagged for review.
 *
 *   npx tsx --env-file=.env --conditions react-server scripts/import/apply-real-titles.ts
 */
import { prisma } from "../../src/lib/prisma";
import { updateProject } from "../../src/lib/resourceProjects";
import { addTeamLeadInTransaction } from "../../src/lib/resourceTeams";

const url = process.env.DATABASE_URL ?? "";
const isLocal = /^mysql:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\/kpi_scorecard(\?|$)/.test(url);
const ALLOWED_REMOTE_HOST = process.env.XONE_ALLOW_REMOTE_RESET_HOST ?? "";
const isAllowedRemote = ALLOWED_REMOTE_HOST !== "" && url.includes(`@${ALLOWED_REMOTE_HOST}`) && url.includes("/kpi_scorecard");
if (!isLocal && !isAllowedRemote) throw new Error("Refusing: DATABASE_URL must be the local kpi_scorecard database (or an explicitly allowed remote host).");

interface NewRole { name: string; dept: "mgmt" | "delivery" | "pm" | "bu" }
const NEW_ROLES: NewRole[] = [
  { name: "Team Lead", dept: "delivery" },
  { name: "Head of Projects", dept: "pm" },
  { name: "Project Coordinator", dept: "pm" },
  { name: "Head of Program", dept: "pm" },
  { name: "Regional Manager", dept: "mgmt" },
  { name: "Head of PMO", dept: "mgmt" },
  { name: "Chief Digital Officer", dept: "mgmt" },
  { name: "Delivery Head", dept: "mgmt" },
];

// fullName -> new staff Role name.
const ROLE_CHANGES: Record<string, string> = {
  "Ali Adil": "Development Manager",
  "Saim Ahmed": "Team Lead",
  "Mannan Maqbool": "Head of Projects",
  "Rizwan Karim": "Team Lead",
  "Darsha Asif": "Project Coordinator",
  "Sarim Ahmed": "Team Lead",
  "Naveed Ahmed": "Head of Program",
  "Shafaq Jawed": "Development Manager",
  "Farhan Siddique": "Team Lead",
  "Mubashira Khan": "Project Manager",
  "Haris Baloch": "Regional Manager",
  "Vikram Kumar": "Team Lead",
  "Zohaib Ghafoor": "Development Manager",
  "Muhammad Anas": "Team Lead",
  "Mohamed Ben Arbia": "Project Manager",
  "Muhammad Raza": "Team Lead",
  "Saad Abdul Rahim Lakhani": "Chief Digital Officer",
  "Munawar Hussain": "Delivery Head",
  "Haroon Rashid": "Head of PMO",
};

// fullName -> project code to set as that project's real Development Manager (applied after any move below).
const PROJECT_DM: Record<string, string> = { "Ali Adil": "ARTEA", "Shafaq Jawed": "CBBANK", "Zohaib Ghafoor": "CFG" };

// fullName -> project code to create a ProjectTeam for, with that person as Team Lead.
const TEAM_LEADS: Record<string, string> = {
  "Saim Ahmed": "ARTEA", "Rizwan Karim": "ARTEA", "Sarim Ahmed": "CAB", "Farhan Siddique": "CBBANK",
  "Vikram Kumar": "CFG", "Muhammad Anas": "WIFAK", "Muhammad Raza": "BPM",
};

async function main() {
  const admin = await prisma.user.findUniqueOrThrow({ where: { username: "raheel.rehman" }, select: { id: true } });
  const depts = await prisma.department.findMany();
  const deptByKey: Record<string, number> = {
    mgmt: depts.find((d) => d.name === "Management")!.id, delivery: depts.find((d) => d.name === "Project Delivery")!.id,
    pm: depts.find((d) => d.name === "Project Management")!.id, bu: depts.find((d) => d.name === "Business Unit")!.id,
  };

  const dmAdmin = await prisma.adminRole.findUniqueOrThrow({ where: { name: "Development Manager" } });
  const hodAdmin = await prisma.adminRole.findUniqueOrThrow({ where: { name: "Head of Delivery" } });
  const teamLeadAdmin = await prisma.adminRole.upsert({
    where: { name: "Team Lead" }, update: {},
    create: { name: "Team Lead", canViewResources: true, canCreateRequest: true, canViewPerformanceDetail: true, canViewPerformanceSummary: true, canUseAI: true },
  });

  const roleByName = new Map<string, { id: number; departmentId: number | null }>();
  for (const r of NEW_ROLES) {
    const role = await prisma.role.upsert({ where: { name: r.name }, update: {}, create: { name: r.name, departmentId: deptByKey[r.dept] } });
    roleByName.set(r.name, role);
    if (!(await prisma.kpiTemplate.findFirst({ where: { roleId: role.id, status: "ACTIVE" } }))) {
      await prisma.kpiTemplate.create({ data: { roleId: role.id, version: 1, status: "ACTIVE", effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
        items: { create: [{ text: "Delivery", weight: 40, order: 1 }, { text: "Quality", weight: 40, order: 2 }, { text: "Collaboration", weight: 20, order: 3 }] } } });
    }
  }
  const seniorTitles = new Set(["Head of Projects", "Head of Program", "Regional Manager", "Chief Digital Officer", "Delivery Head", "Head of PMO"]);

  let updated = 0;
  const missing: string[] = [];
  for (const [fullName, roleName] of Object.entries(ROLE_CHANGES)) {
    const user = await prisma.user.findFirst({ where: { fullName } });
    if (!user) { missing.push(fullName); continue; }
    const role = roleByName.get(roleName) ?? await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
    const adminRoleId = roleName === "Team Lead" ? teamLeadAdmin.id
      : roleName === "Development Manager" ? dmAdmin.id
      : seniorTitles.has(roleName) ? hodAdmin.id
      : undefined;
    await prisma.user.update({ where: { id: user.id }, data: { roleId: role.id, departmentId: role.departmentId, ...(adminRoleId ? { adminRoleId } : {}) } });
    updated++;
  }
  console.log(`Role/title updated for ${updated} people.${missing.length ? ` Not found: ${missing.join(", ")}` : ""}`);

  // Move Zohaib Ghafoor from BPM to CFG before setting him as CFG's Development Manager.
  const zohaib = await prisma.user.findFirst({ where: { fullName: "Zohaib Ghafoor" } });
  const [bpm, cfg] = await Promise.all([prisma.project.findUniqueOrThrow({ where: { projectCode: "BPM" } }), prisma.project.findUniqueOrThrow({ where: { projectCode: "CFG" } })]);
  if (zohaib) {
    const existing = await prisma.projectResourceAssignment.findFirst({ where: { userId: zohaib.id, projectId: bpm.id, status: { not: "CANCELLED" } } });
    if (existing) {
      await prisma.projectResourceAssignment.update({ where: { id: existing.id }, data: { status: "CANCELLED", actualReleaseDate: new Date() } });
      await prisma.projectResourceAssignment.create({ data: { projectId: cfg.id, userId: zohaib.id, allocationPercentage: 100, status: "ACTIVE", assignedByUserId: admin.id } });
      console.log("Zohaib Ghafoor: moved from BPM to CFG.");
    }
  }

  for (const [fullName, code] of Object.entries(PROJECT_DM)) {
    const user = await prisma.user.findFirst({ where: { fullName } });
    if (!user) continue;
    const project = await prisma.project.findUniqueOrThrow({ where: { projectCode: code } });
    await updateProject(project.id, { developmentManagerUserId: user.id }, admin.id);
    console.log(`${code}: Development Manager set to ${fullName}.`);
  }

  const leadsByProject = new Map<string, string[]>();
  for (const [fullName, code] of Object.entries(TEAM_LEADS)) (leadsByProject.get(code) ?? leadsByProject.set(code, []).get(code)!).push(fullName);

  for (const [code, names] of leadsByProject) {
    const project = await prisma.project.findUniqueOrThrow({ where: { projectCode: code } });
    const teamIds: number[] = [];
    for (const fullName of names) {
      const user = await prisma.user.findFirst({ where: { fullName } });
      if (!user) continue;
      const team = await prisma.$transaction((tx) => addTeamLeadInTransaction(tx, { projectId: project.id, teamLeadUserId: user.id, actorId: admin.id }), { isolationLevel: "Serializable" });
      teamIds.push(team.id);
      console.log(`${code}: ${fullName} is now Team Lead (team ${team.id}).`);
    }
    // Exactly one Team Lead on this project: unambiguous, so link the project's other assignments to them.
    if (teamIds.length === 1 && names.length === 1) {
      const lead = await prisma.user.findFirstOrThrow({ where: { fullName: names[0] } });
      const currentProject = await prisma.project.findUniqueOrThrow({ where: { id: project.id }, select: { developmentManagerUserId: true } });
      const excludeIds = [lead.id, ...(currentProject.developmentManagerUserId ? [currentProject.developmentManagerUserId] : [])];
      const others = await prisma.projectResourceAssignment.findMany({ where: { projectId: project.id, status: { not: "CANCELLED" }, userId: { notIn: excludeIds } } });
      for (const a of others) await prisma.projectResourceAssignment.update({ where: { id: a.id }, data: { projectTeamId: teamIds[0], teamLeadUserId: lead.id } });
      console.log(`${code}: linked ${others.length} other assignment(s) to ${names[0]}'s team.`);
    } else if (teamIds.length > 1) {
      console.log(`${code}: has ${teamIds.length} Team Leads (${names.join(", ")}) — which engineers belong to which is ambiguous, left unlinked. Assign manually in Admin -> Project readiness.`);
    }
  }
}

main().finally(() => prisma.$disconnect());
