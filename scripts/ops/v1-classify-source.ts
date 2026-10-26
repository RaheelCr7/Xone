/**
 * READ-ONLY classification of the authoritative allocation source against the target database.
 *   DATABASE_URL=... XONE_EMPLOYEE_ID_MAP_FILE=<map.json> [XONE_ONBOARDING_FILE=<onboarding.json>] \
 *   XONE_CLASSIFICATION_OUT=.xone/backups/classification.json npx tsx --conditions react-server scripts/ops/v1-classify-source.ts
 * Prints counts only; the per-person file (names/IDs) is written to the path you choose (keep it private).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../../src/lib/prisma";
import { classifySourceEmployees, summarizeClasses, type OnboardingRecord } from "../../src/lib/migration/sourceClassification";

async function main() {
   const sourcePath = path.resolve(process.cwd(), process.env.XONE_MAIN_ALLOCATION_FILE ?? "scripts/data/main_allocation_migration.json");
   const source = JSON.parse(fs.readFileSync(sourcePath, "utf8")) as { resources: { employeeId: string; employeeName: string; migrationAction: string }[]; unresolvedNewResources: { name: string; projectCode: string }[] };
   const mapPath = process.env.XONE_EMPLOYEE_ID_MAP_FILE;
   const identityMap: Record<string, string> = mapPath ? JSON.parse(fs.readFileSync(path.resolve(process.cwd(), mapPath), "utf8")) : {};
   const onboarding: Record<string, OnboardingRecord> | undefined = process.env.XONE_ONBOARDING_FILE ? JSON.parse(fs.readFileSync(path.resolve(process.cwd(), process.env.XONE_ONBOARDING_FILE), "utf8")) : undefined;
   const users = await prisma.user.findMany({ select: { username: true, isActive: true, isSuspended: true } });
   const usersByUsername = new Map(users.map((user) => [user.username.toLowerCase(), user]));
   const classified = classifySourceEmployees({ rows: source.resources, identityMap, usersByUsername, onboarding });
   const counts = summarizeClasses(classified);
   const db = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
   console.log(`Source classification against ${db} (read-only): ${classified.length} employees, ${source.unresolvedNewResources.length} unresolved new names (never created)`);
   console.table(counts);
   const out = process.env.XONE_CLASSIFICATION_OUT;
   if (out) {
      const names = new Map(source.resources.map((row) => [row.employeeId, row.employeeName]));
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.writeFileSync(path.resolve(out), JSON.stringify({ database: db, counts, people: classified.map((row) => ({ ...row, name: names.get(row.employeeId) })), unresolvedNewNames: source.unresolvedNewResources }, null, 2));
      console.log(`Per-person file written: ${out}`);
   }
   const blocking = counts.DATA_REQUIRED + counts.NEW_USER_REQUIRED + counts.UNRESOLVED;
   process.exitCode = blocking > 0 ? 2 : 0;   // 2 = people need a decision before a full load; not an error
}

main().finally(() => prisma.$disconnect());
