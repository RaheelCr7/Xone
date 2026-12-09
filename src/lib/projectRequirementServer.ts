import "server-only";
import { prisma } from "@/lib/prisma";
import { requiresProject } from "@/lib/projectRequirement";

/** Ids (from `userIds`, or everyone when omitted) who are NOT expected to be on a project. */
export async function getNoProjectNeededUserIds(userIds?: number[]): Promise<Set<number>> {
  if (userIds && userIds.length === 0) return new Set();
  const people = await prisma.user.findMany({
    where: userIds ? { id: { in: userIds } } : {},
    select: { id: true, department: { select: { kind: true, name: true, unit: { select: { name: true } } } } },
  });
  return new Set(people.filter((p) => !requiresProject(p.department?.name, p.department?.kind)).map((p) => p.id));
}
