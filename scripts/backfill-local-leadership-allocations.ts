/** Default missing local leadership capacity bookings; dry run unless --apply is supplied. */
import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { syncLeadershipAllocations } from "../src/lib/project/leadershipAllocations";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/xone_local" || process.env.NODE_ENV === "production") throw new Error("Only local xone_local is supported.");
const apply = process.argv.includes("--apply");
class DryRun extends Error {}
async function main() {
   try {
      await prisma.$transaction(async tx => {
         const actor = await tx.user.findFirstOrThrow({ where: { isSuperAdmin: true, isActive: true } });
         const projects = await tx.project.findMany({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, orderBy: { id: "asc" } });
         const before = await tx.projectResourceAssignment.count({ where: { isLeadershipBooking: true } });
         for (const project of projects) await syncLeadershipAllocations(tx, project.id, actor.id);
         const after = await tx.projectResourceAssignment.count({ where: { isLeadershipBooking: true } });
         console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", projects: projects.length, created: after - before }));
         if (!apply) throw new DryRun();
      }, { isolationLevel: "Serializable", timeout: 30000 });
   } catch (error) { if (!(error instanceof DryRun)) throw error; }
}
main().finally(() => prisma.$disconnect());
