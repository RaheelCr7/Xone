/**
 * F4 verification fixture — leadership setup and Team Lead backfill AFTER the main allocation import.
 * Disposable databases only (name must match xone_f4_*):
 *   DATABASE_URL=mysql://.../xone_f4_verify npx tsx --conditions react-server scripts/demo/f4-operationalize.ts
 *
 * This stands in for the Admin's decisions on the demo data: which Development Manager / Team Leads run each
 * project and which Team Lead owns each assignment. In production those choices come from people, never from a script.
 * CAB (no Development Manager) and MMG (assignments left without a Team Lead) are intentionally left BLOCKED.
 */
import "dotenv/config";
import { prisma } from "../../src/lib/prisma";
import { updateProject } from "../../src/lib/resourceProjects";
import { createTeam } from "../../src/lib/resourceTeams";
import { backfillAssignmentTeamLeadsAs, getProjectReadiness } from "../../src/lib/project/readiness";

const url = process.env.DATABASE_URL ?? "";
if (!/\/xone_(f4|rc_promotion)_[A-Za-z0-9_]+(\?|$)/.test(url)) throw new Error("Refusing to run: DATABASE_URL must target a disposable xone_f4_* database.");

const PLAN: Record<string, { dm: string | null; leads: string[]; backfill: boolean }> = {
   ARTEA: { dm: "ali.adil", leads: ["saimahmed", "muhammadraza"], backfill: true },
   CB_BANK: { dm: "ali.adil", leads: ["rizwankarim"], backfill: true },
   MAURITANIA: { dm: "ali.adil", leads: ["demo_a1096"], backfill: true },
   CFG: { dm: "ali.adil", leads: ["muhammadraza", "rizwankarim"], backfill: true },
   WIFAK: { dm: "ali.adil", leads: ["demo_a1166"], backfill: true },
   SUPPORT: { dm: "ali.adil", leads: ["demo_a1141"], backfill: true },
   MMG: { dm: "ali.adil", leads: ["muhammadfarhan"], backfill: false },   // left for the browser remediation test
   CAB: { dm: null, leads: ["demo_a1227"], backfill: false },              // blocked: no Development Manager
   DIB: { dm: "ali.adil", leads: [], backfill: false },                    // blocked: no Team Lead
};

async function main() {
   const admin = await prisma.user.findUniqueOrThrow({ where: { username: "raheel" }, select: { id: true } });
   const userId = async (username: string) => (await prisma.user.findUniqueOrThrow({ where: { username }, select: { id: true } })).id;
   for (const [code, plan] of Object.entries(PLAN)) {
      const project = await prisma.project.findUniqueOrThrow({ where: { projectCode: code } });
      if (plan.dm && project.developmentManagerUserId !== (await userId(plan.dm))) await updateProject(project.id, { developmentManagerUserId: await userId(plan.dm) }, admin.id);
      for (const lead of plan.leads) {
         const leadId = await userId(lead);
         if (!(await prisma.projectTeam.findFirst({ where: { projectId: project.id, teamLeadUserId: leadId, active: true } }))) await createTeam({ projectId: project.id, name: `Team ${lead}`, teamLeadUserId: leadId, actorId: admin.id });
      }
      if (plan.dm && plan.leads.length > 0 && project.status !== "ACTIVE") await updateProject(project.id, { status: "ACTIVE" }, admin.id);
   }
   // Backfill: the fixture "chooses" a Team Lead per assignment by cycling the project's leads.
   let done = 0;
   for (const row of await getProjectReadiness()) {
      if (!PLAN[row.projectCode]?.backfill) continue;
      const items = row.problemAssignments.filter((a) => a.issue === "MISSING_TEAM_LEAD").map((a, i) => ({ assignmentId: a.assignmentId, teamLeadUserId: row.teamLeads[i % row.teamLeads.length].userId }));
      const outcomes = await backfillAssignmentTeamLeadsAs(admin.id, items);
      const failed = outcomes.filter((o) => !o.ok);
      if (failed.length) console.error(row.projectCode, failed);
      done += outcomes.length - failed.length;
   }
   console.log(`Backfilled ${done} assignments.`);
   for (const row of await getProjectReadiness()) console.log(row.projectCode.padEnd(11), row.state.padEnd(8), `missingTL=${row.missingTeamLeadAssignments}`, row.blockers.map((b) => b.code).join(","));
}

main().finally(() => prisma.$disconnect());
