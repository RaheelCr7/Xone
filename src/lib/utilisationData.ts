import "server-only";
import { automaticShare } from "@/lib/resource/automaticAllocation";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";

import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { canViewStaffLevel, hasCapability, isSuperAdmin, type UserWithRole } from "@/lib/auth";
import { getAccessibleProjectIds } from "@/lib/projectScope";
import { loadHolidaySet, workingWeekdays } from "@/lib/leave/leaveBalances";
import { resourceUtilisation, type ProjectUtilisation, type UtilisationRow } from "@/lib/utilisationCore";

const day = (date: Date) => format(date, "d MMM yyyy");

type Reach = { all: boolean; full: Set<number>; teamOnly: Set<number> };

/**
 * Utilisation is project resourcing, so visibility follows the project rather than each person (a released person
 * must stay visible to the managers of the project they worked on). Org-wide resource viewers and Super Admins see
 * everything they are scoped to; a Development Manager or Project Manager sees their whole project; a Team Lead sees
 * the people of the team they lead.
 */
async function projectReach(user: UserWithRole): Promise<Reach> {
  if (isSuperAdmin(user)) return { all: true, full: new Set(), teamOnly: new Set() };
  if (hasCapability(user, "canViewAllResources")) {
    const ids = await getAccessibleProjectIds(user, { hasOrgWideDefault: true, includePM: true });
    return ids === null ? { all: true, full: new Set(), teamOnly: new Set() } : { all: false, full: new Set(ids), teamOnly: new Set() };
  }
  if (!hasCapability(user, "canViewResources")) return { all: false, full: new Set(), teamOnly: new Set() };
  const led = await prisma.project.findMany({
    where: { OR: [{ developmentManagerUserId: user.id }, { projectManagerUserId: user.id }, { teams: { some: { teamLeadUserId: user.id, active: true } } }] },
    select: { id: true, developmentManagerUserId: true, projectManagerUserId: true },
  });
  const full = new Set(led.filter((p) => p.developmentManagerUserId === user.id || p.projectManagerUserId === user.id).map((p) => p.id));
  const teamOnly = new Set(led.filter((p) => !full.has(p.id)).map((p) => p.id));
  return { all: false, full, teamOnly };
}

/** Who has been on each project and for how many man-days, for the projects the viewer may see. */
export async function loadUtilisation(user: UserWithRole, asOf: Date = new Date()): Promise<ProjectUtilisation[]> {
  const showLevel = canViewStaffLevel(user);
  const reach = await projectReach(user);
  if (!reach.all && reach.full.size === 0 && reach.teamOnly.size === 0) return [];

  const assignments = await withAutomaticRelations(prisma.projectResourceAssignment.findMany({
    where: { status: { not: "CANCELLED" }, ...(reach.all ? {} : { projectId: { in: [...reach.full, ...reach.teamOnly] } }) },
    select: {
      id: true, plannedReleaseDate: true, userId: true,
      teamLeadUserId: true,
      projectTeam: { select: { teamLeadUserId: true } },
      projectId: true,
      allocationPercentage: true,
      startDate: true,
      actualReleaseDate: true,
      status: true,
      updatedAt: true,
      user: { select: { fullName: true, jobTitle: true, role: { select: { name: true } } } },
      project: { select: { id: true, projectCode: true, name: true, status: true, startDate: true, expectedEndDate: true } },
    },
  }));
  if (assignments.length === 0) return [];

  const allBookings = await withAutomaticRelations(prisma.projectResourceAssignment.findMany({ where: { userId: { in: [...new Set(assignments.map(a => a.userId))] }, status: { not: "CANCELLED" } } }));
  const earliest = assignments.reduce((min, a) => (a.startDate < min ? a.startDate : min), asOf);
  const holidays = await loadHolidaySet(earliest, asOf);
  const weekdays = workingWeekdays();

  type Entry = { project: (typeof assignments)[number]["project"]; rows: UtilisationRow[]; people: Map<number, { name: string; subtitle: string }>; hidden: Set<number> };
  const byProject = new Map<number, Entry>();
  for (const a of assignments) {
    const entry: Entry = byProject.get(a.projectId) ?? { project: a.project, rows: [], people: new Map(), hidden: new Set<number>() };
    byProject.set(a.projectId, entry);
    const ownTeam = a.teamLeadUserId === user.id || a.projectTeam?.teamLeadUserId === user.id;
    if (!reach.all && !reach.full.has(a.projectId) && !ownTeam) {
      entry.hidden.add(a.userId);
      continue;
    }
    const released = a.status === "RELEASED" || a.actualReleaseDate !== null;
    entry.rows.push({
      userId: a.userId,
      allocation: a.allocationPercentage,
      allocationAt: day => automaticShare(a, allBookings, day),
      start: a.startDate,
      end: released ? (a.actualReleaseDate ?? a.updatedAt) : null,
      released,
    });
    entry.people.set(a.userId, { name: a.user.fullName, subtitle: (showLevel ? a.user.role?.name : a.user.jobTitle) ?? "" });
  }

  return [...byProject.values()]
    .filter((entry) => entry.rows.length > 0)
    .map(({ project, rows, people, hidden }) => ({
      projectId: project.id,
      code: project.projectCode,
      name: project.name,
      status: project.status,
      start: project.startDate ? day(project.startDate) : null,
      end: project.expectedEndDate ? day(project.expectedEndDate) : null,
      hiddenResources: [...hidden].filter((id) => !people.has(id)).length,
      resources: resourceUtilisation(rows, asOf, holidays, weekdays).map((r) => ({
        userId: r.userId,
        name: people.get(r.userId)?.name ?? "Unknown",
        subtitle: people.get(r.userId)?.subtitle ?? "",
        phase: r.phase,
        workingDays: r.workingDays,
        manDays: r.manDays,
        allocation: r.allocation,
        from: day(r.firstDay),
        to: r.lastDay ? day(r.lastDay) : null,
      })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
