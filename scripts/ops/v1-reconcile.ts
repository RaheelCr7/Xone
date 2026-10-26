/**
 * XOne V1 reconciliation (READ-ONLY). Safe to run against any environment, including production:
 * it only reads, prints the database name, and exits 1 when a BLOCKER exists.
 *   npx tsx --conditions react-server scripts/ops/v1-reconcile.ts [--json]
 */
import "dotenv/config";
import path from "node:path";
import { prisma } from "../../src/lib/prisma";
import { runV1Reconciliation, summarize } from "../../src/lib/reconcile/v1Reconcile";

async function main() {
   const url = new URL(process.env.DATABASE_URL ?? "");
   const findings = await runV1Reconciliation({
      mainAllocationFile: path.resolve(process.cwd(), "scripts/data/main_allocation_migration.json"),
      identityMapFile: process.env.XONE_EMPLOYEE_ID_MAP_FILE ? path.resolve(process.cwd(), process.env.XONE_EMPLOYEE_ID_MAP_FILE) : path.resolve(process.cwd(), "scripts/data/main_allocation_identity_map.json"),
   });
   const summary = summarize(findings);
   if (process.argv.includes("--json")) {
      console.log(JSON.stringify({ database: url.pathname.slice(1), host: url.hostname, summary, findings }, null, 2));
   } else {
      console.log(`XOne V1 reconciliation — database ${url.pathname.slice(1)} on ${url.hostname} (read-only)`);
      for (const level of ["BLOCKER", "WARNING", "PASS"] as const) for (const f of findings.filter((item) => item.level === level)) console.log(`${level.padEnd(8)} [${f.area}] ${f.message}`);
      console.log(`\nPASS ${summary.pass}  WARNING ${summary.warning}  BLOCKER ${summary.blocker}`);
   }
   process.exitCode = summary.blocker > 0 ? 1 : 0;
}

main().finally(() => prisma.$disconnect());
