/**
 * Creates the 7 requested demo projects (Artea, BPM, CFG, Wifak, DiB, Support, CAB), each assigned
 * to one of the demo Development Managers (dm1-dm4), round-robin. Safe to re-run: skips any
 * project code that already exists.
 *   npx tsx --conditions react-server scripts/demo/create-demo-projects.ts
 */
import { prisma } from "../../src/lib/prisma";
import { createProject } from "../../src/lib/resourceProjects";

const PROJECTS = ["Artea", "BPM", "CFG", "Wifak", "DiB", "Support", "CAB"];

async function main() {
  const dms = await prisma.user.findMany({
    where: { username: { in: ["dm1", "dm2", "dm3", "dm4"] } },
    orderBy: { username: "asc" },
    select: { id: true, username: true },
  });
  if (dms.length === 0) throw new Error("No demo Development Managers (dm1-dm4) found — seed the demo org first.");

  for (let i = 0; i < PROJECTS.length; i++) {
    const name = PROJECTS[i];
    const code = name.toUpperCase();
    const existing = await prisma.project.findUnique({ where: { projectCode: code } });
    if (existing) {
      console.log(`${code}: already exists, skipped.`);
      continue;
    }
    const dm = dms[i % dms.length];
    const project = await createProject({ projectCode: code, name, developmentManagerUserId: dm.id });
    console.log(`${code}: created (id ${project.id}, status ${project.status}, DM ${dm.username}).`);
  }
}

main().finally(() => prisma.$disconnect());
