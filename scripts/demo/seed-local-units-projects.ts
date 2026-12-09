/** Additive sample organization coverage. Only runs against the local xone_local database. */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient, type AssignmentStatus, type DepartmentKind, type ProjectStatus, type User } from "../../src/generated/prisma/client";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("Only the local xone_local database is supported.");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}T00:00:00Z`);
const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000);
const marker = "LOCAL_UNIT_PROJECT_COVERAGE_V1";

const units: { name: string; code: string; department: string; kind: DepartmentKind; people: string[]; projects: string[]; role: string }[] = [
   { name: "Shared Services", code: "SS", department: "Quality & Infrastructure", kind: "SHARED_FUNCTION", people: ["Rehan Aziz", "Nadia Sohail", "Taimoor Shah", "Areeba Nasir", "Shayan Mir", "Mehwish Akram"], projects: ["Quality Engineering Hub", "Cloud Operations Expansion", "Infrastructure Refresh"], role: "Quality Engineer" },
   { name: "Sales", code: "SALES", department: "Business Development", kind: "SHARED_FUNCTION", people: ["Kamran Saeed", "Sobia Irfan", "Haris Memon", "Rabia Saleh", "Faraz Khalil", "Aiman Rashid"], projects: ["CRM Modernization", "Partner Channel Launch", "Regional Sales Enablement"], role: "Business Analyst" },
   { name: "Managed Services", code: "MS", department: "Service Operations", kind: "SHARED_FUNCTION", people: ["Noman Ashraf", "Sidra Zafar", "Furqan Butt", "Hafsa Nisar", "Yasir Latif", "Nimra Waseem"], projects: ["Banking Application Support", "Service Desk Rollout", "Platform Reliability"], role: "Support Engineer" },
   { name: "Management", code: "MGMT", department: "Project Management", kind: "PMO", people: ["Adnan Zia", "Bushra Waqar", "Shahmeer Arif", "Rida Salman", "Adeel Mansoor", "Saira Habib"], projects: ["Portfolio Governance", "Enterprise Planning", "Operating Model Review"], role: "PMO Analyst" },
];

async function main() {
   const passwordHash = await bcrypt.hash(randomBytes(18).toString("base64url"), 12);
   const result = await prisma.$transaction(async (tx) => {
      if (await tx.auditLog.findFirst({ where: { action: marker } })) return null;
      if (await tx.user.count({ where: { employeeNo: { startsWith: "UNIT-" } } })) throw new Error("Sample unit employees already exist; refusing to overwrite them.");
      const admin = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      const head = await tx.user.findUniqueOrThrow({ where: { employeeNo: "EMP-HEAD" } });
      const delivery = await tx.unit.findUniqueOrThrow({ where: { name: "Project Delivery" } });
      const deliveryDepartment = await tx.department.findUniqueOrThrow({ where: { name: "Project Delivery" } });
      const bank = await tx.project.findUniqueOrThrow({ where: { projectCode: "BANK-01" }, include: { teams: { where: { active: true }, take: 1 } } });
      const bankTeam = bank.teams[0];
      if (!bankTeam?.teamLeadUserId) throw new Error("Digital Banking needs an active Team Lead before seeding cross-unit assignments.");
      const leaveType = await tx.leaveType.findFirstOrThrow({ where: { active: true }, orderBy: { displayOrder: "asc" } });
      const leadPermissions = await tx.adminRole.create({ data: {
         name: "Unit Coordinator", canViewResources: true, canViewProjects: true, canViewBench: true,
         canCreateRequest: true, canViewSkillsMatrix: true, canViewForecast: true, canViewCapacity: true,
         canViewPerformanceSummary: true, canViewPerformanceDetail: true, canViewPerformanceHistory: true,
      } });
      await tx.unit.updateMany({ where: { id: delivery.id, headUserId: null }, data: { headUserId: head.id } });
      const skills = [];
      for (const [code, name] of [["QA_AUTOMATION", "QA Automation"], ["CLOUD_OPS", "Cloud Operations"], ["BUSINESS_ANALYSIS", "Business Analysis"], ["PROJECT_MANAGEMENT", "Project Management"]]) {
         skills.push(await tx.skill.upsert({ where: { name }, update: {}, create: { code, name, category: "FUNCTIONAL", createdBy: admin.id } }));
      }
      const counts = { people: 0, departments: 0, projects: 0, teams: 0, assignments: 0, requests: 0, candidates: 0, skills: 0, approvedLeave: 0, pendingLeave: 0 };
      const createdUnits: { name: string; activeProject: string; plannedProject: string; onHoldProject: string }[] = [];
      for (const [index, definition] of units.entries()) {
         const unit = await tx.unit.findUniqueOrThrow({ where: { name: definition.name } });
         const department = await tx.department.create({ data: { name: definition.department, kind: definition.kind, unitId: unit.id } });
         await tx.projectDepartment.upsert({ where: { projectId_departmentId: { projectId: bank.id, departmentId: department.id } }, update: {}, create: { projectId: bank.id, departmentId: department.id } });
         counts.departments++;
         const managerRole = await tx.role.create({ data: { name: `${definition.name} Manager`, departmentId: department.id } });
         const leadRole = await tx.role.create({ data: { name: `${definition.name} Lead`, departmentId: department.id } });
         const staffRole = await tx.role.create({ data: { name: definition.role, departmentId: department.id, warningPolicyApplies: true } });
         const people: User[] = [];
         for (const [personIndex, fullName] of definition.people.entries()) {
            const username = fullName.toLowerCase().replaceAll(" ", ".");
            people.push(await tx.user.create({ data: {
               fullName, username, email: `${username}@example.com`, employeeNo: `UNIT-${definition.code}-${personIndex + 1}`,
               passwordHash, departmentId: department.id, roleId: personIndex === 0 ? managerRole.id : personIndex === 1 ? leadRole.id : staffRole.id,
               reportsToId: personIndex === 0 ? head.id : people[personIndex === 1 ? 0 : 1].id,
               adminRoleId: personIndex < 2 ? leadPermissions.id : null,
               jobTitle: personIndex === 0 ? managerRole.name : personIndex === 1 ? leadRole.name : definition.role,
               employmentType: personIndex === 5 ? "CONTRACT" : "PERMANENT", joiningDate: day(-180),
            } }));
            counts.people++;
         }
         const [manager, lead, ...staff] = people;
         await tx.department.update({ where: { id: department.id }, data: { hodId: manager.id } });
         await tx.unit.updateMany({ where: { id: unit.id, headUserId: null }, data: { headUserId: definition.name === "Management" ? head.id : manager.id } });
         const projects = [];
         for (const [projectIndex, name] of definition.projects.entries()) {
            const status: ProjectStatus = ["ACTIVE", "PLANNED", "ON_HOLD"][projectIndex] as ProjectStatus;
            const project = await tx.project.create({ data: {
               projectCode: `${definition.code}-${101 + projectIndex}`, name, clientName: ["Internal Services", "Crescent Commercial", "Harbor Financial", "Corporate Office"][index],
               description: ["Operational delivery with shared specialists and scheduled releases.", "Upcoming initiative with future starters and open staffing demand.", "Work paused pending the next client milestone; maintenance coverage continues."][projectIndex],
               unitId: unit.id, status, projectManagerUserId: manager.id, deliveryManagerUserId: head.id, developmentManagerUserId: manager.id,
               hopUserId: definition.kind === "PMO" ? manager.id : null,
               startDate: day(projectIndex === 1 ? 7 : -45), expectedEndDate: day(90 + projectIndex * 30), createdBy: admin.id,
               departments: { create: { departmentId: department.id } },
               developmentManagerPeriods: { create: { userId: manager.id, effectiveFrom: day(-45), changedByUserId: admin.id } },
            } });
            const team = await tx.projectTeam.create({ data: { projectId: project.id, name: `${definition.code} Delivery`, teamLeadUserId: lead.id } });
            projects.push({ ...project, team });
            counts.projects++; counts.teams++;
         }
         async function assign(userId: number, project: { id: number; team: { id: number; teamLeadUserId: number | null } }, percent: number, start: number, end: number, status: AssignmentStatus = "ACTIVE") {
            counts.assignments++;
            return tx.projectResourceAssignment.create({ data: {
               userId, projectId: project.id, projectTeamId: project.team.id, teamLeadUserId: project.team.teamLeadUserId,
               projectRole: definition.role, allocationPercentage: percent, startDate: day(start), plannedReleaseDate: day(end), status,
               assignedByUserId: admin.id,
               ...(status === "RELEASE_SCHEDULED" ? { releaseScheduledByUserId: admin.id, releaseReason: "Scheduled project handover" } : {}),
            } });
         }
         await assign(staff[0].id, projects[0], 100, -30, 14, "RELEASE_SCHEDULED");
         await assign(staff[1].id, projects[0], 60, -30, 90);
         await assign(staff[1].id, { ...bank, team: bankTeam }, 40, -30, 90);
         await assign(staff[2].id, projects[0], 50, -30, 90);
         await assign(staff[2].id, projects[2], 20, -30, 14);
         await assign(staff[2].id, projects[1], 50, 21, 100, "PLANNED");
         await assign(staff[3].id, projects[1], 100, 7, 100, "PLANNED");
         for (const [staffIndex, person] of staff.entries()) {
            for (let i = 0; i < 2; i++) {
               await tx.userSkill.create({ data: { userId: person.id, skillId: skills[(index + i) % skills.length].id, proficiencyLevel: staffIndex % 2 ? "ADVANCED" : "INTERMEDIATE", yearsExperience: 2 + staffIndex, isPrimary: i === 0 } });
               counts.skills++;
            }
         }
         for (let i = 0; i < 2; i++) {
            const project = projects[i];
            const request = await tx.resourceRequest.create({ data: {
               projectId: project.id, projectTeamId: project.team.id, requestedByUserId: lead.id, requiredStaffRoleId: staffRole.id,
               requestedProjectRole: definition.role, numberOfResources: i + 1, allocationPercentage: i === 0 ? 25 : 100,
               requiredFromDate: day(7), requiredUntilDate: day(i === 0 ? 14 : 90), priority: ["LOW", "MEDIUM", "HIGH", "CRITICAL"][index] as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
               status: i === 0 ? "UNDER_REVIEW" : "REQUESTED", reason: i === 0 ? "Additional coverage during project handover." : "Staff the next delivery phase.",
               ...(i === 0 ? { reviewedByUserId: admin.id, reviewedAt: new Date() } : {}),
               requiredSkills: { create: { skillId: skills[index].id, minimumProficiency: "INTERMEDIATE", minimumYearsExperience: 2 } },
            } });
            counts.requests++;
            if (i === 0) {
               await tx.resourceRequestCandidate.create({ data: { resourceRequestId: request.id, userId: staff[2].id, proposedAllocationPercentage: 25, proposedStartDate: day(7), proposedEndDate: day(14), proposedByUserId: admin.id, proposedAt: new Date(), status: "PROPOSED" } });
               counts.candidates++;
            }
         }
         await tx.leaveRequest.create({ data: { userId: staff[0].id, leaveTypeId: leaveType.id, startDate: day(2), endDate: day(4), status: "APPROVED", approverId: lead.id, approverSource: "DIRECT_MANAGER", decidedById: admin.id, decidedAt: new Date() } });
         await tx.leaveRequest.create({ data: { userId: staff[2].id, leaveTypeId: leaveType.id, startDate: day(9), endDate: day(9), startPortion: "FIRST_HALF", endPortion: "FIRST_HALF", status: "PENDING", approverId: lead.id, approverSource: "DIRECT_MANAGER" } });
         counts.approvedLeave++; counts.pendingLeave++;
         if (index < 2) {
            const historical = await tx.project.create({ data: {
               projectCode: `${definition.code}-099`, name: index === 0 ? "Data Center Consolidation" : "Legacy CRM Pilot", unitId: unit.id,
               status: index === 0 ? "COMPLETED" : "CANCELLED", startDate: day(-120), expectedEndDate: day(-45), actualEndDate: day(-45),
               developmentManagerUserId: manager.id, createdBy: admin.id, departments: { create: { departmentId: department.id } },
            } });
            counts.projects++;
            if (index === 0) {
               await tx.projectResourceAssignment.create({ data: { userId: staff[0].id, projectId: historical.id, teamLeadUserId: lead.id, allocationPercentage: 100, startDate: day(-120), plannedReleaseDate: day(-45), actualReleaseDate: day(-45), status: "RELEASED", assignedByUserId: admin.id, releasedByUserId: admin.id } });
               counts.assignments++;
            }
         }
         createdUnits.push({ name: unit.name, activeProject: projects[0].name, plannedProject: projects[1].name, onHoldProject: projects[2].name });
      }
      const manager = await tx.user.findUniqueOrThrow({ where: { employeeNo: "EMP-DM1" } });
      const lead = await tx.user.findUniqueOrThrow({ where: { employeeNo: "EMP-LEAD1" } });
      const expansion = await tx.project.create({ data: {
         projectCode: "CLOUD-02", name: "Cloud Migration", unitId: delivery.id, status: "PLANNED", developmentManagerUserId: manager.id,
         startDate: day(14), expectedEndDate: day(120), createdBy: admin.id,
         departments: { create: { departmentId: deliveryDepartment.id } },
         developmentManagerPeriods: { create: { userId: manager.id, effectiveFrom: day(-1), changedByUserId: admin.id } },
      } });
      const team = await tx.projectTeam.create({ data: { projectId: expansion.id, name: "Migration Team", teamLeadUserId: lead.id } });
      for (const employeeNo of ["EMP-RESOURCE01", "EMP-RESOURCE02"]) {
         const person = await tx.user.findUniqueOrThrow({ where: { employeeNo } });
         await tx.projectResourceAssignment.create({ data: { userId: person.id, projectId: expansion.id, projectTeamId: team.id, teamLeadUserId: lead.id, allocationPercentage: 100, startDate: day(14), plannedReleaseDate: day(120), status: "PLANNED", assignedByUserId: admin.id } });
         counts.assignments++;
      }
      await tx.project.create({ data: { projectCode: "INSIGHT-02", name: "Customer Insights Discovery", unitId: delivery.id, status: "PLANNED", startDate: day(30), expectedEndDate: day(120), description: "Awaiting Development Manager and Team Lead setup before staffing.", createdBy: admin.id, departments: { create: { departmentId: deliveryDepartment.id } } } });
      counts.projects += 2; counts.teams++;
      await tx.auditLog.create({ data: { category: "ADMIN", actorId: admin.id, action: marker, details: JSON.stringify({ counts, units: createdUnits }) } });
      return { counts, units: createdUnits };
   }, { timeout: 90_000 });
   console.log(result ? JSON.stringify(result, null, 2) : "Unit and project coverage already exists; no records changed.");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
