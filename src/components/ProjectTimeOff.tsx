import type { UserWithRole } from "@/lib/auth";
import type { ProjectView } from "@/lib/projectAccess";
import { getResourceTimeOffContext } from "@/lib/resource/resourceTimeOff";
import { loadHolidaySet, workingWeekdays } from "@/lib/leave/leaveBalances";
import { addCalendarDays, daysBetween, formatCalendarDay, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";
import { timelineWorkingOffsets, contributionNumber } from "@/lib/timelineContribution";
import { projectReleaseBoundary } from "@/lib/resource/releaseDates";
import { projectTimeOffRows, shortDay } from "@/lib/timelineView";

export default async function ProjectTimeOff({ actor, view }: { actor: UserWithRole; view: ProjectView }) {
   if (view.scope.selfOnly) return null;
   const from = localCalendarDay();
   const span = 90;
   const to = addCalendarDays(from, span - 1);
   const endFor = (row: ProjectView["assignments"][number]) => {
      const boundary = projectReleaseBoundary(row.plannedReleaseDate, view.project.expectedEndDate);
      return row.actualReleaseDate && boundary ? new Date(Math.min(row.actualReleaseDate.getTime(), boundary.getTime())) : row.actualReleaseDate ?? boundary;
   };
   const assignments = view.assignments.filter(row => {
      const end = endFor(row);
      return row.status !== "RELEASED" && row.status !== "CANCELLED" && row.startDate < addCalendarDays(to, 1) && (!end || (end > from && end > row.startDate));
   });
   const ids = [...new Set(assignments.map(row => row.userId))];
   const [{ spans, authorizedUserIds }, holidays] = await Promise.all([getResourceTimeOffContext(actor, ids, from, to), loadHolidaySet(from, to)]);
   const offsets = timelineWorkingOffsets(formatCalendarDay(from), span, holidays, workingWeekdays());
   const off = (date: Date) => daysBetween(from, parseCalendarDay(date));
   const people = ids.map(userId => {
      const own = assignments.filter(row => row.userId === userId);
      return { userId, name: own[0].fullName, subtitle: own[0].roleName ?? "", booked: 0, freeFromOff: null, freeFromLabel: null,
         items: own.filter(row => row.status !== "RELEASED" && row.status !== "CANCELLED").map(row => {
            const end = endFor(row);
            return { id: row.assignmentId, projectId: view.project.id, projectName: view.project.name, percent: row.allocationPercentage, startOff: off(row.startDate), endOff: end ? off(end) : null, startLabel: "", endLabel: null, teamLead: row.teamLeadName, startsLater: row.startDate > from };
         }),
         leave: spans.filter(leave => leave.userId === userId).map(leave => {
            const endOff = off(parseCalendarDay(leave.endDate)) + leave.endHalf;
            const resume = offsets.find(day => day + 1 > endOff);
            return { id: leave.id, startOff: off(parseCalendarDay(leave.startDate)) + leave.startHalf, endOff, label: leave.label, resumeLabel: resume === undefined ? undefined : `${shortDay(formatCalendarDay(addCalendarDays(from, resume)))}${endOff > resume ? " (second half)" : ""}` };
         }),
      };
   });
   const rows = projectTimeOffRows({ people, span, workingOffsets: offsets, todayOff: 0, planningFromOff: 0, ticks: [] });
   const awayPeople = new Set(rows.map(row => row.userId)).size;
   return <section id="project-time-off" className="mt-6 scroll-mt-24 rounded-2xl border border-rose-200 bg-surface p-5" aria-labelledby="project-time-off-title" data-testid="project-upcoming-time-off">
      <h2 id="project-time-off-title" className="text-lg font-semibold text-ink">Upcoming time off <span className="ml-2 rounded-full bg-rose-50 px-2 py-1 text-sm text-rose-700">{awayPeople} {awayPeople === 1 ? "person" : "people"}</span></h2>
      <p className="mt-2 text-sm text-slate-500">Approved absences during project assignments in the next 90 days. Use these dates to plan cover with your Heads.</p>
      <div className="mt-4 space-y-3">{rows.map(row => <div key={row.key} className="grid gap-3 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4"><div><p className="font-semibold text-ink">{row.name}</p><p className="mt-1 text-xs text-slate-500">{row.role}</p></div><div><p className="text-xs text-slate-500">Time off</p><p className="mt-1 font-medium text-rose-700">{row.label}</p></div><div><p className="text-xs text-slate-500">Working days off</p><p className="mt-1 font-semibold text-ink">{contributionNumber(row.daysOff ?? 0)} days</p></div><div><p className="text-xs text-slate-500">Available again</p><p className="mt-1 font-medium text-emerald-700">{row.resumeLabel ?? "Beyond this period"}</p></div></div>)}
      {rows.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No upcoming approved absences are visible during these project assignments.</p>}</div>
      {authorizedUserIds.length < ids.length && <p className="mt-3 text-xs text-slate-500">Leave dates are shown for {authorizedUserIds.length} of {ids.length} people according to your access.</p>}
   </section>;
}
