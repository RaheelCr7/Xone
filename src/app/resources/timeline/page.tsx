import Link from "next/link";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getResourceScope } from "@/lib/authorization";
import { listApprovedLeave } from "@/lib/leave/availability";
import { addCalendarDays, daysBetween, formatCalendarDay, localCalendarDay, parseCalendarDay } from "@/lib/leave/leaveRules";
import Card from "@/components/ui/Card";
import NoAccess from "@/components/NoAccess";

const COLORS = ["bg-sky-400", "bg-emerald-400", "bg-violet-400", "bg-amber-400", "bg-teal-400", "bg-indigo-400", "bg-fuchsia-400", "bg-lime-500", "bg-orange-400"];
const WEEK_OPTIONS = [8, 12, 26];
const MAX_PEOPLE = 80;

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ from?: string; weeks?: string; project?: string }> }) {
   const user = await requireUser();
   if (!hasCapability(user, "canViewResources") && !hasCapability(user, "canViewAllResources") && !isSuperAdmin(user)) return <NoAccess />;
   const sp = await searchParams;
   const weeks = WEEK_OPTIONS.includes(Number(sp.weeks)) ? Number(sp.weeks) : 12;
   let from = addCalendarDays(localCalendarDay(), -7);
   try { if (sp.from) from = parseCalendarDay(sp.from); } catch { /* keep default */ }
   const to = addCalendarDays(from, weeks * 7);
   const span = daysBetween(from, to);
   const projectFilter = Number(sp.project) > 0 ? Number(sp.project) : undefined;

   const scope = await getResourceScope(user);
   const rows = await prisma.projectResourceAssignment.findMany({
      where: {
         userId: { in: scope }, status: { not: "CANCELLED" }, startDate: { lt: to }, ...(projectFilter ? { projectId: projectFilter } : {}),
         OR: [{ plannedReleaseDate: null, actualReleaseDate: null }, { plannedReleaseDate: { gt: from } }, { actualReleaseDate: { gt: from } }],
      },
      select: { id: true, userId: true, projectId: true, allocationPercentage: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, project: { select: { projectCode: true, name: true } }, user: { select: { fullName: true, isActive: true } } },
      orderBy: [{ user: { fullName: "asc" } }, { startDate: "asc" }],
   });
   const projects = await prisma.project.findMany({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
   const people = new Map<number, { name: string; items: typeof rows }>();
   for (const row of rows) {
      if (!row.user.isActive) continue;
      const entry = people.get(row.userId) ?? { name: row.user.fullName, items: [] };
      entry.items.push(row);
      people.set(row.userId, entry);
   }
   const listed = [...people.entries()].slice(0, MAX_PEOPLE);
   const leave = await listApprovedLeave(listed.map(([id]) => id), from, to);
   const pct = (day: Date) => Math.max(0, Math.min(100, (daysBetween(from, day) / span) * 100));
   const weekMarks = Array.from({ length: weeks }, (_, i) => addCalendarDays(from, i * 7));
   const todayPct = pct(localCalendarDay());
   const colorOf = (projectId: number) => COLORS[projectId % COLORS.length];

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Assignment timeline</h1>
         <p className="mt-1 text-sm text-slate-500">Who is on which project, week by week. Red marks approved leave; leave never changes an assignment.</p>

         <form className="mt-4 flex flex-wrap items-end gap-3" data-testid="timeline-filters">
            <label className="text-sm text-slate-600">Start<input type="date" name="from" defaultValue={formatCalendarDay(from)} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label>
            <label className="text-sm text-slate-600">Weeks<select name="weeks" defaultValue={weeks} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">{WEEK_OPTIONS.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
            <label className="text-sm text-slate-600">Project<select name="project" defaultValue={sp.project ?? ""} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm"><option value="">All</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <button type="submit" className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200">Apply</button>
         </form>

         {listed.length === 0 ? (
            <Card className="mt-6"><p className="text-sm text-slate-500" data-testid="timeline-empty">No assignments fall inside this window for the people you can see.</p></Card>
         ) : (
            <Card className="mt-6 overflow-x-auto p-0">
               <div className="min-w-[48rem]" data-testid="timeline">
                  <div className="flex border-b border-slate-100 text-[10px] uppercase text-slate-400">
                     <div className="w-40 shrink-0 px-4 py-2">Person</div>
                     <div className="relative h-8 flex-1">{weekMarks.map((mark, i) => <span key={i} className="absolute top-2 -translate-x-1/2 whitespace-nowrap" style={{ left: `${pct(mark)}%` }}>{mark.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</span>)}</div>
                  </div>
                  {listed.map(([userId, person]) => (
                     <div key={userId} className="flex items-center border-b border-slate-50 last:border-0" data-testid={`timeline-row-${userId}`}>
                        <div className="w-40 shrink-0 truncate px-4 py-3 text-sm"><Link href={`/resources/${userId}`} className="font-medium text-sky-700 hover:text-sky-900">{person.name}</Link></div>
                        <div className="relative my-2 h-9 flex-1 rounded bg-slate-50">
                           <span className="absolute top-0 bottom-0 w-px bg-sky-300" style={{ left: `${todayPct}%` }} title="Today" />
                           {person.items.map((item, index) => {
                              const end = item.actualReleaseDate ?? item.plannedReleaseDate ?? to;
                              const left = pct(item.startDate), right = pct(end);
                              return (
                                 <div key={item.id} className={`absolute overflow-hidden rounded px-1 text-[10px] leading-4 text-white ${colorOf(item.projectId)}`} style={{ left: `${left}%`, width: `${Math.max(1, right - left)}%`, top: `${(index % 2) * 50}%`, height: "50%" }} title={`${item.project.name} · ${item.allocationPercentage}%`}>
                                    {item.project.projectCode} {item.allocationPercentage}%
                                 </div>
                              );
                           })}
                           {leave.filter((span) => span.userId === userId).map((span) => (
                              <div key={span.leaveRequestId} className="absolute bottom-0 h-1.5 rounded bg-rose-500" style={{ left: `${pct(span.startDate)}%`, width: `${Math.max(0.8, pct(addCalendarDays(span.endDate, 1)) - pct(span.startDate))}%` }} title="Approved leave" />
                           ))}
                        </div>
                     </div>
                  ))}
               </div>
            </Card>
         )}
         {people.size > MAX_PEOPLE && <p className="mt-2 text-xs text-slate-400">Showing the first {MAX_PEOPLE} of {people.size} people; filter by project to narrow it down.</p>}
      </div>
   );
}
