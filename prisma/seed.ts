import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaMariaDb(process.env.DATABASE_URL as string);
const prisma = new PrismaClient({ adapter });

const DESIGNATIONS: Record<string, string[]> = {
  "Backend Developer": [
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
  "Frontend Developer": [
    "UI fully implements acceptance criteria & business rules",
    "Unit testing complete (happy, negative, edge, regression)",
    "All API response states handled in UI",
    "Error handling / try-catch in every applicable function",
    "Loading indicator shown and dismissed correctly",
    "Missing values handled gracefully (N/A default)",
    "No hardcoded UI text — all strings via i18n (English & Lithuanian)",
    "UI verified: alignment, icons, loaders, spacing, messages",
    "Responsive across supported breakpoints/devices",
    "Reusable components used, no duplicate implementations",
    "No hardcoded indexes; nesting depth within limit",
    "Coding standards followed, no dead/debug code",
    "Function comments include author & description",
    "Console clean — no JS errors/warnings (web & mobile)",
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
  seesFullOverview: boolean;
  warningPolicyApplies: boolean;
}[] = [
  { name: "Delivery Head", isTopOfHierarchy: true, seesFullOverview: true, warningPolicyApplies: false },
  { name: "Dev Manager", isTopOfHierarchy: false, seesFullOverview: true, warningPolicyApplies: false },
  { name: "Team Lead", isTopOfHierarchy: false, seesFullOverview: false, warningPolicyApplies: true },
  { name: "Developer", isTopOfHierarchy: false, seesFullOverview: false, warningPolicyApplies: true },
];

async function main() {
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: {
        isTopOfHierarchy: role.isTopOfHierarchy,
        seesFullOverview: role.seesFullOverview,
        warningPolicyApplies: role.warningPolicyApplies,
      },
      create: role,
    });
  }

  for (const [name, kpis] of Object.entries(DESIGNATIONS)) {
    const designation = await prisma.designation.upsert({
      where: { name },
      update: {},
      create: { name },
    });

    const existing = await prisma.kpi.count({ where: { designationId: designation.id } });
    if (existing === 0 && kpis.length > 0) {
      await prisma.kpi.createMany({
        data: kpis.map((text, index) => ({
          designationId: designation.id,
          text,
          order: index,
        })),
      });
    }
  }

  console.log("Seed complete: roles, designations, and KPIs are in place.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
