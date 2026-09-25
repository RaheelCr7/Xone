/**
 * Local Resource Management Seed Data
 * 
 * Generates realistic demo data for R7 validation:
 * - 50 users (various roles, departments)
 * - 10 projects (various statuses)
 * - 18 project teams
 * - 100+ assignments (various allocation patterns)
 * - 25 resource requests
 * - 35 skills
 * - 100+ user skills
 * 
 * Run: npx tsx prisma/seed-resource-management.ts
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { assertDisposableDatabaseUrl, assertResourceSeedPrerequisites } from "./verificationDatabase";

function assertDestructiveSeedAllowed(): void {
   if (!["development", "test"].includes(process.env.NODE_ENV ?? "") || process.env.XONE_ALLOW_DESTRUCTIVE_SEED !== "true" || process.env.XONE_DISPOSABLE_DB !== "true") {
      throw new Error("Refusing destructive Resource seed. Require development/test NODE_ENV plus XONE_ALLOW_DESTRUCTIVE_SEED=true and XONE_DISPOSABLE_DB=true.");
   }
   assertDisposableDatabaseUrl(process.env.DATABASE_URL);
}

assertDestructiveSeedAllowed();

function buildAdapter(): PrismaMariaDb {
   const databaseUrl = process.env.DATABASE_URL as string;
   if (process.env.DATABASE_SSL !== "true") {
      return new PrismaMariaDb(databaseUrl);
   }
   const url = new URL(databaseUrl);
   return new PrismaMariaDb({
      host: url.hostname,
      port: url.port ? Number(url.port) : 4000,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, ""),
      ssl: { minVersion: "TLSv1.2" },
      connectionLimit: 3,
      connectTimeout: 15000,
   });
}

const adapter = buildAdapter();
const prisma = new PrismaClient({ adapter });

// ─── Data Definitions ───

const ROLES = ["Developer", "Team Lead", "Dev Manager", "QA Engineer", "DevOps Engineer", "Data Engineer", "Designer"];

const SKILLS = [
   { code: "JAVA", name: "Java", category: "PROGRAMMING_LANGUAGE" },
   { code: "SPRING", name: "Spring Boot", category: "FRAMEWORK" },
   { code: "REACT", name: "React", category: "FRAMEWORK" },
   { code: "ANGULAR", name: "Angular", category: "FRAMEWORK" },
   { code: "NODE", name: "Node.js", category: "FRAMEWORK" },
   { code: "PYTHON", name: "Python", category: "PROGRAMMING_LANGUAGE" },
   { code: "POSTGRES", name: "PostgreSQL", category: "DATABASE" },
   { code: "MONGO", name: "MongoDB", category: "DATABASE" },
   { code: "REDIS", name: "Redis", category: "DATABASE" },
   { code: "AWS", name: "AWS", category: "CLOUD" },
   { code: "AZURE", name: "Azure", category: "CLOUD" },
   { code: "DOCKER", name: "Docker", category: "TOOL" },
   { code: "K8S", name: "Kubernetes", category: "TOOL" },
   { code: "TEMENOS_INF", name: "Temenos Infinity", category: "PRODUCT" },
   { code: "TEMENOS_T24", name: "Temenos Transact", category: "PRODUCT" },
   { code: "QA_AUTO", name: "QA Automation", category: "FUNCTIONAL" },
   { code: "SELENIUM", name: "Selenium", category: "TOOL" },
   { code: "CYPRESS", name: "Cypress", category: "TOOL" },
   { code: "FIGMA", name: "Figma", category: "TOOL" },
   { code: "UI_UX", name: "UI/UX Design", category: "FUNCTIONAL" },
   { code: "AGILE", name: "Agile/Scrum", category: "METHODOLOGY" },
   { code: "JIRA", name: "Jira", category: "TOOL" },
   { code: "GIT", name: "Git", category: "TOOL" },
   { code: "CI_CD", name: "CI/CD", category: "METHODOLOGY" },
   { code: "TERRAFORM", name: "Terraform", category: "TOOL" },
   { code: "GRAPHQL", name: "GraphQL", category: "FRAMEWORK" },
   { code: "REST", name: "REST APIs", category: "FRAMEWORK" },
   { code: "MICROSERVICES", name: "Microservices", category: "METHODOLOGY" },
   { code: "KAFKA", name: "Kafka", category: "TOOL" },
   { code: "ELASTIC", name: "Elasticsearch", category: "TOOL" },
   { code: "DATABRICKS", name: "Databricks", category: "TOOL" },
   { code: "SPARK", name: "Apache Spark", category: "TOOL" },
   { code: "ML", name: "Machine Learning", category: "DOMAIN" },
   { code: "BA", name: "Business Analysis", category: "FUNCTIONAL" },
   { code: "PM", name: "Project Management", category: "MANAGEMENT" },
];

const PROJECTS = [
   { code: "ARTEA", name: "Artea Platform", client: "Artea Bank" },
   { code: "BPM", name: "BPM Digital", client: "BPM Corp" },
   { code: "CBK", name: "CBK Mobile", client: "CBK" },
   { code: "INFINITY", name: "Infinity Gateway", client: "Temenos" },
   { code: "DASHBOARD", name: "Analytics Dashboard", client: "Internal" },
   { code: "PAYMENTS", name: "Payment Hub", client: "PayCo" },
   { code: "LENDING", name: "Lending Platform", client: "LendTech" },
   { code: "KYC", name: "KYC Automation", client: "RegTech" },
   { code: "CORE", name: "Core Banking", client: "BankCore" },
   { code: "PORTAL", name: "Customer Portal", client: "Portal Inc" },
];

const PROFICIENCIES: string[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"];

function random<T>(arr: T[]): T {
   return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
   return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function main() {
   console.log("Seeding Resource Management data...");

   const existingUsers = await prisma.user.findMany({ where: { isActive: true } });
   assertResourceSeedPrerequisites(existingUsers.length, PROJECTS.length, SKILLS.length);

   // Clear existing RM data (preserve users created in previous seeds)
   await prisma.projectResourceAssignment.deleteMany();
   await prisma.resourceRequestCandidate.deleteMany();
   await prisma.resourceRequestSkill.deleteMany();
   await prisma.resourceRequest.deleteMany();
   await prisma.projectTeam.deleteMany();
   await prisma.project.deleteMany();
   await prisma.userSkill.deleteMany();
   await prisma.skill.deleteMany();

   // ─── Skills ───
   console.log("Creating skills...");
   const skillMap = new Map<string, number>();
   for (const sk of SKILLS) {
      const skill = await prisma.skill.create({
         data: { code: sk.code, name: sk.name, category: sk.category as any, active: true },
      });
      skillMap.set(sk.code, skill.id);
   }

   // ─── Projects ───
   console.log("Creating projects...");
   const projectMap = new Map<string, number>();
   for (const proj of PROJECTS) {
      const project = await prisma.project.create({
         data: {
            projectCode: proj.code,
            name: proj.name,
            clientName: proj.client,
            description: `${proj.name} for ${proj.client}`,
            status: "ACTIVE",
            startDate: new Date("2026-01-01"),
            expectedEndDate: new Date("2026-12-31"),
         },
      });
      projectMap.set(proj.code, project.id);
   }

   // ─── Get existing users ───
   // ─── Project Teams ───
   console.log("Creating project teams...");
   const teams: { id: number; projectId: number; name: string }[] = [];
   const teamNames = ["Backend", "Frontend", "QA", "DevOps", "Data", "Mobile"];
   for (const proj of PROJECTS) {
      const numTeams = randomInt(1, 3);
      const selectedTeams = teamNames.sort(() => Math.random() - 0.5).slice(0, numTeams);
      for (const teamName of selectedTeams) {
         const tlUser = random(existingUsers);
         const team = await prisma.projectTeam.create({
            data: {
               projectId: projectMap.get(proj.code)!,
               name: teamName,
               teamLeadUserId: tlUser.id,
               active: true,
            },
         });
         teams.push({ id: team.id, projectId: projectMap.get(proj.code)!, name: teamName });
      }
   }

   // ─── User Skills ───
   console.log("Creating user skills...");
   for (const user of existingUsers) {
      const numSkills = randomInt(2, 6);
      const selectedSkills = SKILLS.sort(() => Math.random() - 0.5).slice(0, numSkills);
      for (const sk of selectedSkills) {
         try {
            await prisma.userSkill.create({
               data: {
                  userId: user.id,
                  skillId: skillMap.get(sk.code)!,
                  proficiencyLevel: random(PROFICIENCIES) as any,
                  yearsExperience: randomInt(1, 12),
                  isPrimary: Math.random() > 0.7,
               },
            });
         } catch { /* skip duplicates */ }
      }
   }

   // ─── Assignments ───
   console.log("Creating assignments...");
   const today = new Date();
   for (const user of existingUsers) {
      const allocationType = Math.random();
      if (allocationType < 0.15) {
         // Bench (0%) — no assignments
         continue;
      }

      const numProjects = allocationType < 0.4 ? 1 : allocationType < 0.7 ? 2 : 3;
      let totalAllocation = 0;

      for (let i = 0; i < numProjects; i++) {
         const proj = random(PROJECTS);
         const team = teams.filter(t => t.projectId === projectMap.get(proj.code));
         const allocation = i === 0 ? randomInt(30, 100) : randomInt(10, Math.max(10, 100 - totalAllocation));
         totalAllocation += allocation;

         const startDate = new Date(today);
         startDate.setDate(startDate.getDate() - randomInt(30, 180));

         const hasRelease = Math.random() > 0.5;
         const releaseDate = hasRelease ? new Date(today) : null;
         if (hasRelease) {
            releaseDate!.setDate(releaseDate!.getDate() + randomInt(7, 90));
         }

         try {
            await prisma.projectResourceAssignment.create({
               data: {
                  projectId: projectMap.get(proj.code)!,
                  projectTeamId: team.length > 0 ? random(team).id : null,
                  userId: user.id,
                  projectRole: random(ROLES),
                  allocationPercentage: allocation,
                  startDate,
                  plannedReleaseDate: releaseDate,
                  status: "ACTIVE",
                  assignedByUserId: 1,
               },
            });
         } catch { /* skip duplicates */ }

         if (totalAllocation >= 100) break;
      }
   }

   // ─── Resource Requests ───
   console.log("Creating resource requests...");
   const priorities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
   const statuses = ["REQUESTED", "UNDER_REVIEW", "PARTIALLY_FULFILLED", "FULFILLED"];
   for (let i = 0; i < 25; i++) {
      const proj = random(PROJECTS);
      const reqSkills = SKILLS.sort(() => Math.random() - 0.5).slice(0, randomInt(1, 4));
      const fromDate = new Date(today);
      fromDate.setDate(fromDate.getDate() + randomInt(7, 60));
      const untilDate = new Date(fromDate);
      untilDate.setMonth(untilDate.getMonth() + randomInt(3, 12));

      const request = await prisma.resourceRequest.create({
         data: {
            projectId: projectMap.get(proj.code)!,
            projectTeamId: teams.filter(t => t.projectId === projectMap.get(proj.code)).map(t => t.id)[0] || null,
            requestedByUserId: random(existingUsers).id,
            requiredStaffRoleId: null,
            requestedProjectRole: random(ROLES),
            numberOfResources: randomInt(1, 4),
            allocationPercentage: randomInt(50, 100),
            requiredFromDate: fromDate,
            requiredUntilDate: untilDate,
            priority: random(priorities) as any,
            reason: `Need resources for ${proj.name}`,
            status: random(statuses) as any,
         },
      });

      // Add skill requirements
      for (const sk of reqSkills) {
         try {
            await prisma.resourceRequestSkill.create({
               data: {
                  resourceRequestId: request.id,
                  skillId: skillMap.get(sk.code)!,
                  minimumProficiency: random(PROFICIENCIES) as any,
                  minimumYearsExperience: randomInt(1, 5),
                  requirementType: Math.random() > 0.5 ? "REQUIRED" : "PREFERRED",
                  weight: randomInt(1, 5),
               },
            });
         } catch { /* skip duplicates */ }
      }
   }

   // ─── Summary ───
   const counts = {
      skills: await prisma.skill.count(),
      projects: await prisma.project.count(),
      teams: await prisma.projectTeam.count(),
      assignments: await prisma.projectResourceAssignment.count(),
      requests: await prisma.resourceRequest.count(),
      userSkills: await prisma.userSkill.count(),
   };

   console.log("\n✅ Resource Management seed complete:");
   console.table(counts);
}

main()
   .catch((e) => {
      console.error("Seed failed:", e);
      process.exit(1);
   })
   .finally(() => prisma.$disconnect());
