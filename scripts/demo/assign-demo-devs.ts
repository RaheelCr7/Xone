/**
 * Assigns the demo developers (Junior/Developer/Senior Developer roles) across the 7 demo
 * projects at 100% allocation, round-robin, leaving the last 5 unassigned (bench).
 * Safe to re-run: skips anyone who already has an active assignment.
 *   npx tsx --conditions react-server scripts/demo/assign-demo-devs.ts
 */
import { prisma } from "../../src/lib/prisma";
import { createAssignment } from "../../src/lib/resourceAssignments";

const PROJECT_CODES = ["ARTEA", "BPM", "CFG", "WIFAK", "DIB", "SUPPORT", "CAB"];
const BENCH_COUNT = 5;

async function main() {
  const [projects, admin, devs] = await Promise.all([
    prisma.project.findMany({ where: { projectCode: { in: PROJECT_CODES } }, select: { id: true, projectCode: true } }),
    prisma.user.findUniqueOrThrow({ where: { username: "raheel" }, select: { id: true } }),
    prisma.user.findMany({
      where: { isActive: true, role: { name: { in: ["Junior Developer", "Developer", "Senior Developer"] } } },
      orderBy: { username: "asc" },
      select: { id: true, username: true, projectAssignments: { where: { status: { not: "CANCELLED" } }, select: { id: true } } },
    }),
  ]);
  if (projects.length !== PROJECT_CODES.length) throw new Error(`Expected ${PROJECT_CODES.length} projects, found ${projects.length}. Create them first.`);
  const projectsByCode = new Map(projects.map((p) => [p.projectCode, p]));
  const orderedProjects = PROJECT_CODES.map((c) => projectsByCode.get(c)!);

  const toAssign = devs.slice(0, Math.max(0, devs.length - BENCH_COUNT));
  const bench = devs.slice(toAssign.length);

  let assigned = 0, skipped = 0;
  for (let i = 0; i < toAssign.length; i++) {
    const dev = toAssign[i];
    if (dev.projectAssignments.length > 0) { skipped++; continue; }
    const project = orderedProjects[i % orderedProjects.length];
    await createAssignment({ projectId: project.id, userId: dev.id, allocationPercentage: 100, assignedByUserId: admin.id });
    assigned++;
  }
  console.log(`Assigned ${assigned}, skipped ${skipped} (already assigned), bench: ${bench.length} (${bench.map((b) => b.username).join(", ")}).`);
}

main().finally(() => prisma.$disconnect());
