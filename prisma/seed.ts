import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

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

const ROLE_KPIS: Record<string, string[]> = {
  Developer: [
    "Business rules & acceptance criteria fully implemented",
    "Unit testing complete (happy, negative, edge, regression)",
    "All API response states handled (success, error, empty, null, timeout, invalid)",
    "Error handling / try-catch in every applicable function",
    "Inputs and objects validated (null/undefined safe)",
    "Reusable services/functions used, no duplicate logic",
    "No hardcoded indexes or unsafe assumptions",
    "Nesting depth kept within limit (max 3)",
    "Coding standards followed, no dead/debug code",
    "Function comments include author & description",
    "Performance considered (queries/APIs optimized)",
    "Delivered within sprint commitment",
  ],
  "Team Lead": [
    "Sprint planning & task allocation effective",
    "Delivery ownership — features on time",
    "100% code reviewed and compliant",
    "Technical verification of rules/architecture/standards",
    "Unit test verification across team",
    "Quality gate — only production-ready work passed to QA",
    "Defect management — QA/UAT/prod defects minimized",
    "Team mentoring & technical coaching",
    "Risk & blocker management, proactive",
    "Stakeholder communication & timely escalation",
    "Process compliance",
    "Continuous improvement promoted",
  ],
  "Dev Manager": [
    "Delivery across all teams on time",
    "Team Leads mentored and supported effectively",
    "Cross-team risk & blocker resolution",
    "Process and standards compliance across teams",
    "Stakeholder communication & escalation",
    "Defect trends managed across teams",
    "Resourcing & sprint capacity planned well",
    "Continuous improvement & best practices driven",
  ],
  "Delivery Head": [],
};

const ROLES: {
  name: string;
  isTopOfHierarchy: boolean;
  warningPolicyApplies: boolean;
}[] = [
  { name: "Delivery Head", isTopOfHierarchy: true, warningPolicyApplies: false },
  { name: "Dev Manager", isTopOfHierarchy: false, warningPolicyApplies: false },
  { name: "Team Lead", isTopOfHierarchy: false, warningPolicyApplies: true },
  { name: "Developer", isTopOfHierarchy: false, warningPolicyApplies: true },
];

async function main() {
  const roleRecords = new Map<string, { id: number }>();
  for (const role of ROLES) {
    const record = await prisma.role.upsert({
      where: { name: role.name },
      update: {
        isTopOfHierarchy: role.isTopOfHierarchy,
        warningPolicyApplies: role.warningPolicyApplies,
      },
      create: role,
    });
    roleRecords.set(role.name, record);
  }

  for (const [roleName, kpis] of Object.entries(ROLE_KPIS)) {
    const role = roleRecords.get(roleName);
    if (!role || kpis.length === 0) continue;

    const existing = await prisma.kpi.count({ where: { roleId: role.id } });
    if (existing === 0) {
      await prisma.kpi.createMany({
        data: kpis.map((text, index) => ({
          roleId: role.id,
          text,
          order: index,
        })),
      });
    }
  }

  console.log("Seed complete: roles and role KPIs are in place.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
