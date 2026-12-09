import "server-only";
import { prisma } from "@/lib/prisma";

/** Only load the signed-in manager's descendants; never return unrelated staff. */
export async function getMyReportingTeam(managerId: number) {
   const select = { id: true, fullName: true, reportsToId: true, jobTitle: true, role: { select: { name: true } } } as const;
   const people: Awaited<ReturnType<typeof prisma.user.findMany<{ select: typeof select }>>> = [];
   const seen = new Set([managerId]);
   let frontier = [managerId];
   while (frontier.length) {
      const rows = await prisma.user.findMany({ where: { reportsToId: { in: frontier }, isActive: true, isSuspended: false }, select, orderBy: { fullName: "asc" } });
      const unseen = rows.filter(person => !seen.has(person.id));
      for (const person of unseen) seen.add(person.id);
      people.push(...unseen);
      frontier = unseen.map(person => person.id);
   }
   return people;
}
