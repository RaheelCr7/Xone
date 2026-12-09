/** Add delivery-tracking examples without replacing existing project records. */
import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../../src/generated/prisma/client";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("Only the local xone_local database is supported.");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}T00:00:00Z`);
const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000);
const marker = "LOCAL_PMO_SAMPLE_V1";

async function main() {
   const counts = await prisma.$transaction(async (tx) => {
      if (await tx.auditLog.findFirst({ where: { action: marker } })) return null;
      const admin = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      const codes = ["BANK-01", "PORTAL-01", "PAY-01", "RETAIL-01", "WALLET-01", "HR-01", "CLOUD-02", ...["SS", "SALES", "MS", "MGMT"].flatMap((code) => [101, 102, 103].map((n) => `${code}-${n}`))];
      const projects = await tx.project.findMany({ where: { projectCode: { in: codes }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, include: { _count: { select: { milestones: true, risks: true } } }, orderBy: { id: "asc" } });
      if (!projects.length) throw new Error("Load the local resource and project examples first.");
      const totals = { projects: projects.length, milestones: 0, risks: 0 };
      for (const [index, project] of projects.entries()) {
         if (!project._count.milestones) {
            await tx.projectMilestone.createMany({ data: [
               { projectId: project.id, title: "Scope and delivery plan approved", dueDate: day(-7), status: "COMPLETED", createdByUserId: admin.id },
               { projectId: project.id, title: "Integration readiness review", dueDate: day(index % 3 === 0 ? -2 : 14), status: "IN_PROGRESS", createdByUserId: admin.id },
               { projectId: project.id, title: "Business acceptance and release", dueDate: day(30 + index), status: "PLANNED", createdByUserId: admin.id },
            ] });
            totals.milestones += 3;
         }
         if (!project._count.risks) {
            await tx.projectRisk.createMany({ data: [
               { projectId: project.id, title: index % 2 ? "External integration dependency" : "Specialist coverage during planned leave", severity: index % 3 ? "MEDIUM" : "HIGH", status: "OPEN", mitigation: index % 2 ? "Confirm the interface contract and track the supplier delivery date weekly." : "Arrange a backup specialist and complete a handover before the absence.", createdByUserId: admin.id },
               { projectId: project.id, title: "Acceptance environment readiness", severity: "LOW", status: "MITIGATED", mitigation: "Environment access validated and test data prepared.", createdByUserId: admin.id },
            ] });
            totals.risks += 2;
         }
      }
      await tx.auditLog.create({ data: { category: "ADMIN", actorId: admin.id, action: marker, details: JSON.stringify(totals) } });
      return totals;
   });
   console.log(counts ?? "Delivery-tracking examples already exist; no records changed.");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
