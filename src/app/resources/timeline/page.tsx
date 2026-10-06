import { requireUser, hasCapability, isSuperAdmin, canViewStaffLevel } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getResourceScope } from "@/lib/authorization";
import { listApprovedLeave } from "@/lib/leave/availability";
import { addCalendarDays, daysBetween, formatCalendarDay, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import NoAccess from "@/components/NoAccess";
import AssignmentTimeline from "@/components/AssignmentTimeline";
import PageHeader from "@/components/screen/PageHeader";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import {
   MAX_TIMELINE_PEOPLE,
   addIsoDays,
   axisTicks,
   defaultFrom,
   freeFromOffset,
   mondayOnOrBefore,
   normaliseWeeks,
   rangeLabel,
   shiftDays,
   shortDay,
   type TimelineData,
   type TimelineItem,
   type TimelinePerson,
} from "@/lib/timelineView";

const dayOf = (date: Date) => formatCalendarDay(date);

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ from?: string; weeks?: string; unit?: string; department?: string }> }) {
   const user = await requireUser();
   if (!hasCapability(user, "canViewResources") && !hasCapability(user, "canViewAllResources") && !isSuperAdmin(user)) return <NoAccess />;
   const sp = await searchParams;

   const now = new Date();
   const today = localCalendarDay(now);
   const todayIso = dayOf(today);
   const weeks = normaliseWeeks(Number(sp.weeks));
   let fromIso = defaultFrom(todayIso);
   try { if (sp.from) fromIso = mondayOnOrBefore(dayOf(parseCalendarDay(sp.from))); } catch { /* keep default */ }
   const from = parseCalendarDay(fromIso);
   const span = weeks * 7;
   const to = addCalendarDays(from, span);
   const off = (date: Date) => daysBetween(from, parseCalendarDay(date));
   const todayOffset = daysBetween(from, today);

   const unitFilter = sp.unit && Number.isInteger(Number(sp.unit)) ? Number(sp.unit) : null;
   const departmentFilter = sp.department && Number.isInteger(Number(sp.department)) ? Number(sp.department) : null;
   const scope = await getResourceScope(user);
   const rows = await prisma.projectResourceAssignment.findMany({
      where: {
         userId: { in: scope }, status: { not: "CANCELLED" }, startDate: { lt: to },
         ...(unitFilter !== null || departmentFilter !== null ? { user: { department: { ...(departmentFilter !== null ? { id: departmentFilter } : {}), ...(unitFilter !== null ? { unitId: unitFilter } : {}) } } } : {}),
         OR: [{ plannedReleaseDate: null, actualReleaseDate: null }, { plannedReleaseDate: { gt: from } }, { actualReleaseDate: { gt: from } }],
      },
      select: {
         id: true, userId: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, status: true,
         project: { select: { name: true } },
         teamLead: { select: { fullName: true } },
         projectTeam: { select: { teamLead: { select: { fullName: true } } } },
         user: { select: { fullName: true, isActive: true, jobTitle: true, role: { select: { name: true } } } },
      },
      orderBy: [{ user: { fullName: "asc" } }, { startDate: "asc" }],
   });

   const showLevel = canViewStaffLevel(user);
   const grouped = new Map<number, { name: string; subtitle: string; booked: number; items: TimelineItem[]; ends: (number | null)[] }>();
   for (const row of rows) {
      if (!row.user.isActive) continue;
      if (row.status === "RELEASED" && !row.actualReleaseDate) continue;
      const entry = grouped.get(row.userId) ?? { name: row.user.fullName, subtitle: (showLevel ? row.user.role?.name : row.user.jobTitle) ?? "", booked: 0, items: [], ends: [] };
      const releases = [row.plannedReleaseDate, row.actualReleaseDate].filter((d): d is Date => d !== null);
      const end = releases.length > 0 ? new Date(Math.min(...releases.map((d) => d.getTime()))) : null;
      const startOff = off(row.startDate);
      const endOff = end ? off(end) : null;
      entry.items.push({
         id: row.id,
         projectId: row.projectId,
         projectName: row.project.name,
         percent: row.allocationPercentage,
         startOff,
         endOff,
         startLabel: shortDay(dayOf(row.startDate)),
         endLabel: end ? shortDay(addIsoDays(dayOf(end), -1)) : null,
         teamLead: row.teamLead?.fullName ?? row.projectTeam?.teamLead?.fullName ?? null,
         startsLater: startOff > todayOffset,
      });
      entry.ends.push(endOff);
      if (isAssignmentEffective(row, now)) entry.booked += row.allocationPercentage;
      grouped.set(row.userId, entry);
   }

   const listed = [...grouped.entries()].slice(0, MAX_TIMELINE_PEOPLE);
   const leave = await listApprovedLeave(listed.map(([id]) => id), from, addCalendarDays(to, -1));
   const people: TimelinePerson[] = listed.map(([userId, entry]) => {
      const free = freeFromOffset(entry.ends, span);
      return {
         userId,
         name: entry.name,
         subtitle: entry.subtitle,
         booked: entry.booked,
         items: entry.items,
         leave: leave.filter((l) => l.userId === userId).map((l) => ({
            id: l.leaveRequestId,
            startOff: off(l.startDate),
            endOff: off(l.endDate) + 1,
            label: `${shortDay(dayOf(l.startDate))}${dayOf(l.startDate) === dayOf(l.endDate) ? "" : ` to ${shortDay(dayOf(l.endDate))}`}`,
         })),
         freeFromOff: free,
         freeFromLabel: free === null ? null : shortDay(addIsoDays(fromIso, free)),
      };
   });

   const data: TimelineData = {
      span,
      todayOff: todayOffset >= 0 && todayOffset < span ? todayOffset : null,
      ticks: axisTicks(fromIso, weeks),
      people,
   };

   const filterQuery = `${unitFilter !== null ? `&unit=${unitFilter}` : ""}${departmentFilter !== null ? `&department=${departmentFilter}` : ""}`;
   const href = (params: { from?: string; weeks: number }) => `/resources/timeline?weeks=${params.weeks}${params.from ? `&from=${params.from}` : ""}${filterQuery}`;
   const shift = shiftDays(weeks);
   const nav = {
      rangeText: rangeLabel(fromIso, addIsoDays(fromIso, span - 1)),
      prevHref: href({ from: addIsoDays(fromIso, -shift), weeks }),
      nextHref: href({ from: addIsoDays(fromIso, shift), weeks }),
      todayHref: href({ weeks }),
      onDefaultWindow: fromIso === defaultFrom(todayIso),
      ranges: [4, 12, 26].map((w) => ({ weeks: w, href: href({ from: fromIso, weeks: w }), active: w === weeks })),
   };

   return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
         <ResourceWorkspace user={user} active="timeline" />
         <PageHeader title="Assignment timeline" subtitle="Who is on which project, week by week. Tap a bar for details." />
         <AssignmentTimeline data={data} nav={nav} totalPeople={grouped.size} />
      </div>
   );
}
