/** Additive local sample data. Run with Node 22: npx tsx scripts/demo/seed-local-resources.ts */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient, type Discipline } from "../../src/generated/prisma/client";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") {
  throw new Error("This sample seed only supports the local xone_local database.");
}
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}T00:00:00Z`);
const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000);
const marker = "LOCAL_RESOURCE_SEED_V1";

async function main() {
  const password = randomBytes(18).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await prisma.$transaction(async (tx) => {
    if (await tx.auditLog.findFirst({ where: { action: { in: [marker, "LOCAL_RESOURCE_" + "DEMO_V1"] } } })) return null;
    if (await tx.user.count({ where: { employeeNo: { startsWith: "EMP-RESOURCE" } } })) {
      throw new Error("Sample employees already exist; refusing to overwrite them.");
    }
    const admin = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
    const unit = await tx.unit.upsert({ where: { name: "Project Delivery" }, update: {}, create: { name: "Project Delivery" } });
    const department = await tx.department.upsert({ where: { name: "Project Delivery" }, update: {}, create: { name: "Project Delivery", kind: "DEVELOPMENT", unitId: unit.id } });
    const roles: { id: number }[] = [];
    for (const [name, top] of [["Head of Delivery", true], ["Development Manager", false], ["Team Lead", false], ["Developer", false]] as const) {
      roles.push(await tx.role.create({ data: { name, isTopOfHierarchy: top, departmentId: department.id, warningPolicyApplies: name === "Developer" } }));
    }
    const permissions = await tx.adminRole.create({ data: {
      name: "Delivery Lead", canViewResources: true, canViewProjects: true,
      canViewBench: true, canCreateRequest: true, canViewSkillsMatrix: true,
      canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true,
    } });
    async function person(username: string, fullName: string, level: number, reportsToId?: number, discipline?: Discipline) {
      return tx.user.create({ data: {
        username: fullName.toLowerCase().replaceAll(" ", "."), fullName, passwordHash,
        email: `${fullName.toLowerCase().replaceAll(" ", ".")}@example.com`, employeeNo: `EMP-${username.toUpperCase()}`,
        roleId: roles[level].id, departmentId: department.id, reportsToId,
        adminRoleId: level < 3 ? permissions.id : undefined,
        jobTitle: ["Head of Delivery", "Development Manager", "Team Lead", "Software Engineer"][level],
        discipline, employmentType: "PERMANENT", joiningDate: day(-180),
      } });
    }
    const head = await person("head", "Hamza Farooq", 0);
    const managers = [await person("dm1", "Ayesha Malik", 1, head.id), await person("dm2", "Bilal Ahmed", 1, head.id)];
    const leads = [];
    for (const [i, name] of ["Sara Khan", "Usman Ali", "Hina Shah", "Omar Raza", "Zara Noor", "Fahad Iqbal"].entries()) {
      leads.push(await person(`lead${i + 1}`, `${name}`, 2, managers[i % 2].id));
    }
    await tx.department.updateMany({ where: { id: department.id, hodId: null }, data: { hodId: head.id } });
    const projects = [];
    const teams = [];
    for (const [i, name] of ["Digital Banking", "Customer Portal", "Payment Gateway", "Retail Analytics", "Mobile Wallet", "HR Platform"].entries()) {
      const manager = managers[i % 2];
      const project = await tx.project.create({ data: {
        projectCode: ["BANK-01", "PORTAL-01", "PAY-01", "RETAIL-01", "WALLET-01", "HR-01"][i], name: `${name}`, clientName: ["Crescent Bank", "Vertex Services", "Swift Payments", "Summit Retail", "Nova Finance", "PeopleWorks"][i],
        description: "Delivery project for the client platform.", unitId: unit.id,
        developmentManagerUserId: manager.id, deliveryManagerUserId: head.id,
        projectManagerUserId: manager.id, status: "ACTIVE", startDate: day(-45), expectedEndDate: day(120), createdBy: admin.id,
        departments: { create: { departmentId: department.id } },
        developmentManagerPeriods: { create: { userId: manager.id, effectiveFrom: day(-45), changedByUserId: admin.id } },
      } });
      projects.push(project);
      teams.push(await tx.projectTeam.create({ data: { projectId: project.id, name: "Delivery Team", teamLeadUserId: leads[i].id } }));
    }
    const skillNames = ["React", "TypeScript", "Node.js", "Java", "Python", "MySQL", "AWS", "Docker"];
    const skills = [];
    for (const [i, name] of skillNames.entries()) {
      skills.push(await tx.skill.upsert({ where: { name }, update: {}, create: { code: `SKILL_${i + 1}`, name, category: "OTHER", createdBy: admin.id } }));
    }
    const names = ["Ahmed Siddiqui", "Fatima Hassan", "Ali Akbar", "Maryam Asif", "Hassan Tariq", "Noor Fatima", "Danish Qureshi", "Iqra Khalid", "Saad Mahmood", "Amna Yousuf", "Talha Javed", "Sana Rehman", "Waleed Anwar", "Laiba Saleem", "Imran Sheikh", "Maha Faisal", "Rizwan Bashir", "Anum Rauf", "Shahzaib Haider", "Sadia Abbas", "Zain Mirza", "Komal Nadeem", "Asad Nawaz", "Alina Zahid"];
    let assignments = 0;
    for (const [i, name] of names.entries()) {
      const projectIndex = i % 6;
      const disciplines: Discipline[] = ["FRONTEND", "BACKEND", "FULL_STACK", "MOBILE"];
      const user = await person(`resource${String(i + 1).padStart(2, "0")}`, `${name}`, 3, leads[projectIndex].id, disciplines[i % 4]);
      for (let j = 0; j < 3; j++) {
        await tx.userSkill.create({ data: { userId: user.id, skillId: skills[(i + j) % skills.length].id, proficiencyLevel: j === 0 ? "ADVANCED" : "INTERMEDIATE", yearsExperience: 2 + i % 7, isPrimary: j === 0 } });
      }
      const pattern = Math.floor(i / 4);
      const allocations = pattern === 0 ? [] : pattern === 1 ? [50] : pattern === 2 ? [100] : pattern === 3 ? [60, 40] : pattern === 4 ? [80, 40] : [100];
      for (const [j, allocationPercentage] of allocations.entries()) {
        const index = (projectIndex + j) % 6;
        await tx.projectResourceAssignment.create({ data: {
          userId: user.id, projectId: projects[index].id, projectTeamId: teams[index].id,
          teamLeadUserId: leads[index].id, projectRole: "Software Engineer", allocationPercentage,
          startDate: day(-30), plannedReleaseDate: day(pattern === 5 ? 14 : 90),
          status: pattern === 5 ? "RELEASE_SCHEDULED" : "ACTIVE", assignedByUserId: admin.id,
          ...(pattern === 5 ? { releaseScheduledByUserId: admin.id, releaseReason: "Scheduled project handover" } : {}),
          notes: pattern === 4 ? "Capacity review required (120% total allocation)." : "Project delivery assignment.",
        } });
        assignments++;
      }
    }
    await tx.auditLog.create({ data: { category: "ADMIN", actorId: admin.id, action: marker, details: JSON.stringify({ users: 33, projects: 6, teams: 6, assignments, userSkills: 72 }) } });
    return { users: 33, projects: 6, teams: 6, assignments, userSkills: 72 };
  }, { timeout: 60_000 });
  console.log(result ? JSON.stringify(result) : "already exists; no records changed.");
  // accounts get a random password; use the portal's password reset to sign in as one.
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
