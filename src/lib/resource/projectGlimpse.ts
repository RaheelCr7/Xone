import "server-only";
import { canViewStaffLevel } from "@/lib/auth";
import type { UserWithRole } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import { glimpseMonths, inGlimpseMonth } from "@/lib/projectGlimpse";

export async function getAuthorizedProjectGlimpse(actor: UserWithRole, months: ReturnType<typeof glimpseMonths>) {
  const scope = await getResourceScope(actor);
  const bookings = await prisma.projectResourceAssignment.findMany({
    where: { userId: { in: scope }, user: { isActive: true }, status: { not: "CANCELLED" }, startDate: { lt: months.at(-1)!.end } },
    select: {
      id: true, userId: true, projectId: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
      user: { select: { fullName: true, jobTitle: true, role: { select: { name: true } } } }, project: { select: { name: true, expectedEndDate: true } },
    }, orderBy: [{ project: { name: "asc" } }, { user: { fullName: "asc" } }],
  });
  const projects = [...new Map(bookings.map(row => [row.projectId, { id: row.projectId, name: row.project.name }])).values()].map(project => ({
    ...project,
    cells: months.map(month => [...new Map(bookings.filter(row => row.projectId === project.id && inGlimpseMonth({ ...row, projectEnd: row.project.expectedEndDate }, month)).map(row => [row.userId, { id: row.userId, name: row.user.fullName, role: (canViewStaffLevel(actor) ? row.user.role?.name : row.user.jobTitle) || "Role not set" }])).values()]),
  })).filter(project => project.cells.some(cell => cell.length));
  return projects;
}
