/** Add approved absences for the local sample employees without replacing existing leave. */
import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient, type LeavePortion } from "../../src/generated/prisma/client";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") {
   throw new Error("This seed only supports the local xone_local database.");
}
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}T00:00:00Z`);
const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000);
const day = (offset: number) => new Date(monday.getTime() + offset * 86_400_000);

async function main() {
   const definitions: { employeeNo: string; from: number; to: number; first: LeavePortion; last: LeavePortion }[] = [
      { employeeNo: "EMP-RESOURCE07", from: 2, to: 4, first: "FULL_DAY", last: "FULL_DAY" },
      { employeeNo: "EMP-RESOURCE10", from: 7, to: 11, first: "FULL_DAY", last: "FULL_DAY" },
      { employeeNo: "EMP-RESOURCE05", from: 3, to: 3, first: "FIRST_HALF", last: "FIRST_HALF" },
      { employeeNo: "EMP-RESOURCE14", from: 8, to: 10, first: "SECOND_HALF", last: "FIRST_HALF" },
   ];
   const result = await prisma.$transaction(async (tx) => {
      const admin = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
      const type = await tx.leaveType.findFirstOrThrow({ where: { active: true }, orderBy: { displayOrder: "asc" } });
      const created: { person: string; from: string; to: string; first: LeavePortion; last: LeavePortion }[] = [];
      for (const entry of definitions) {
         const user = await tx.user.findUniqueOrThrow({ where: { employeeNo: entry.employeeNo } });
         const startDate = day(entry.from), endDate = day(entry.to);
         const overlap = await tx.leaveRequest.findFirst({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: endDate }, endDate: { gte: startDate } } });
         if (overlap) {
            if (overlap.status === "APPROVED" && overlap.startDate.getTime() === startDate.getTime() && overlap.endDate.getTime() === endDate.getTime() && overlap.startPortion === entry.first && overlap.endPortion === entry.last) continue;
            throw new Error(`Existing leave overlaps the requested dates for ${user.fullName}; nothing was changed.`);
         }
         await tx.leaveRequest.create({ data: {
            userId: user.id, leaveTypeId: type.id, startDate, endDate,
            startPortion: entry.first, endPortion: entry.last, status: "APPROVED",
            approverId: user.reportsToId ?? admin.id, approverSource: user.reportsToId ? "DIRECT_MANAGER" : "TOP_LEVEL",
            decidedById: admin.id, decidedAt: new Date(),
         } });
         created.push({ person: user.fullName, from: startDate.toISOString().slice(0, 10), to: endDate.toISOString().slice(0, 10), first: entry.first, last: entry.last });
      }
      if (created.length > 0) await tx.auditLog.create({ data: { category: "ADMIN", actorId: admin.id, action: "LOCAL_RESOURCE_LEAVE_SEED_V1", details: JSON.stringify({ created }) } });
      return created;
   });
   console.log(result.length ? JSON.stringify(result, null, 2) : "These approved absences already exist; no records changed.");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
