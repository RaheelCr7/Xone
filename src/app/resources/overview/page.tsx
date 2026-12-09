import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import Link from "next/link";
import NavIcon from "@/components/NavIcon";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getBenchUsers } from "@/lib/resourceBench";
import { getDepartmentOptions } from "@/lib/units";
import NoAccess from "@/components/NoAccess";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/buttonStyles";
import PageHeader from "@/components/screen/PageHeader";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { Stat, toneOf } from "@/components/UnitsBits";
import { addCalendarDays, formatDayShort, localCalendarDay, formatCalendarDay, parseCalendarDay, daysBetween } from "@/lib/leave/leaveRules";
import { getResourceTimeOff } from "@/lib/resource/resourceTimeOff";
import { assignmentTimeOff } from "@/lib/resourceTimeOffView";

const LONG_WAIT_DAYS = 14;
const iconClass = "h-4 w-4 shrink-0";
const focusStyle = "no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2";
const sourceAction = buttonClass({ variant: "outline", size: "md", className: focusStyle });
const chartAction = buttonClass({ variant: "secondary", size: "sm", className: focusStyle });
const recordLink = `inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-slate-700 transition-colors hover:bg-primary-soft hover:text-primary ${focusStyle}`;

export default async function ResourceOverviewPage({ searchParams }: { searchParams: Promise<{ department?: string }> }) {
   const user = await requireUser();
   if (!hasCapability(user, "canViewResources") && !hasCapability(user, "canViewAllResources")) return <NoAccess />;
   const sp = await searchParams;
   const canManagePeople = hasCapability(user, "canManageUsers");
   const canManageDepartments = hasCapability(user, "canManageDepartments");
   const canManageAssignments = hasCapability(user, "canAssignResources") || hasCapability(user, "canEditAssignment") || hasCapability(user, "canScheduleRelease");
   const canOpenProjects = hasCapability(user, "canViewProjects");
   const canManageProjects = canOpenProjects && (hasCapability(user, "canEditProjects") || hasCapability(user, "canManageProjectTeams"));
   const canManageLeave = hasCapability(user, "canManageLeaveTypes");
   const canInspectLeave = canManageLeave || hasCapability(user, "canViewAllLeave");
   const sourceLinks = [
      ...(canManagePeople ? [{ href: "/admin/users", label: "Manage people", icon: "team" }] : []),
      ...(canManageDepartments ? [{ href: "/admin/departments", label: "Manage departments", icon: "building" }] : []),
      ...(canManageProjects ? [{ href: "/admin/projects", label: "Manage projects", icon: "reports" }] : []),
      ...(canManageAssignments ? [{ href: "/resources?view=list", label: "Manage assignments", icon: "sliders" }] : []),
      ...(canInspectLeave ? [{ href: "/leave/team", label: "Leave calendar", icon: "calendar" }] : []),
      ...(canManageLeave ? [{ href: "/leave/approvals", label: "Leave approvals", icon: "approvals" }, { href: "/admin/holidays", label: "Manage holidays", icon: "calendar" }] : []),
   ];
   const departmentFilter = sp.department && Number.isInteger(Number(sp.department)) ? Number(sp.department) : null;

   const [{ rows: allRows }, allBench, departments] = await Promise.all([getAllocationBoard(user), getBenchUsers(user), getDepartmentOptions()]);
   const inFilter = (row: { unitId: number | null; departmentId: number | null }) => (departmentFilter === null || row.departmentId === departmentFilter);
   const rows = allRows.filter(inFilter);
   const bench = allBench.filter(inFilter);
   const ids = new Set(rows.map((row) => row.userId));

   const today = new Date();
   const horizon = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
   const leaving = (await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: [...ids] }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, plannedReleaseDate: { gt: today, lte: horizon } },
      select: { userId: true, plannedReleaseDate: true, user: { select: { fullName: true } }, project: { select: { id: true, name: true } } },
      orderBy: { plannedReleaseDate: "asc" },
      take: 8,
   }))).filter((a) => a.plannedReleaseDate);

   const allocated = rows.filter((row) => row.totalAllocation > 0).length;
   const [approvedTimeOff, assignments] = await Promise.all([
      getResourceTimeOff(user, [...ids], localCalendarDay(today), addCalendarDays(localCalendarDay(today), 30)),
      withAutomaticRelations(prisma.projectResourceAssignment.findMany({
         where: { userId: { in: [...ids] }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED", "PLANNED"] }, allocationPercentage: { gt: 0 } },
         select: { userId: true, startDate: true, plannedReleaseDate: true, actualReleaseDate: true, project: { select: { id: true, name: true } } },
      })),
   ]);
   const peopleById = new Map(rows.map((row) => [row.userId, row]));
   const assignmentsByUser = new Map<number, typeof assignments>();
   for (const assignment of assignments) {
      const list = assignmentsByUser.get(assignment.userId) ?? [];
      list.push(assignment);
      assignmentsByUser.set(assignment.userId, list);
   }
   const timeOff = approvedTimeOff.flatMap((leave) => {
      const person = peopleById.get(leave.userId);
      if (!person) return [];
      const overlapping = (assignmentsByUser.get(leave.userId) ?? []).filter((assignment) => {
         const releases = [assignment.plannedReleaseDate, assignment.actualReleaseDate].filter((date): date is Date => date !== null);
         const end = releases.length ? formatCalendarDay(new Date(Math.min(...releases.map((date) => date.getTime())))) : null;
         return assignmentTimeOff([leave], leave.userId, formatCalendarDay(assignment.startDate), end).length > 0;
      });
      const projects = [...new Map(overlapping.map((assignment) => [assignment.project.id, assignment.project])).values()];
      return projects.length ? [{ leave, person, projects }] : [];
   });
   const over = rows.filter((row) => row.status === "OVERALLOCATED");
   const todayIso = formatCalendarDay(localCalendarDay(today));
   const waits = bench
      .map((person) => ({ person, days: person.benchSince ? daysBetween(parseCalendarDay(person.benchSince), parseCalendarDay(todayIso)) : null }))
      .filter((w): w is { person: (typeof bench)[number]; days: number } => w.days !== null && w.days > LONG_WAIT_DAYS)
      .sort((a, b) => b.days - a.days);

   const byDepartment = departments.filter((department) => departmentFilter === null || department.id === departmentFilter).map((department) => {
      const members = allRows.filter((row) => row.departmentId === department.id && (departmentFilter === null || row.departmentId === departmentFilter));
      return { department, people: members.length, allocated: members.filter((row) => row.totalAllocation > 0).length };
   });

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="overview" />
         <PageHeader title="Resources overview" subtitle="Where people are, who is free, and what needs your attention." />

         {sourceLinks.length > 0 && <Card className="mt-4">
            <h2 className="text-sm font-semibold text-ink">Manage source data</h2>
            <p className="mt-1 text-xs text-slate-500">Charts update from these records. Open a source to make changes using your existing permissions.</p>
            <nav aria-label="Manage overview source data" className="mt-3 flex flex-wrap gap-2">{sourceLinks.map((link) => <Link key={link.href} href={link.href} className={sourceAction}><NavIcon id={link.icon} className={iconClass} />{link.label}</Link>)}</nav>
         </Card>}

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="overview-stats">
            <Stat label="People" value={rows.length}>{canManagePeople && <Link href="/admin/users" className={`mt-3 ${chartAction}`}><NavIcon id="team" className={iconClass} />Manage people</Link>}</Stat>
            <Stat label="Allocated" value={allocated}><p className="mt-1 text-xs text-slate-500">People assigned to at least one project</p>{canManageAssignments && <Link href="/resources?view=list" className={`mt-3 ${chartAction}`}><NavIcon id="sliders" className={iconClass} />Manage assignments</Link>}</Stat>
            <Stat label="On bench" value={bench.length}>{canManageAssignments && <Link href="/resources/bench" className={`mt-3 ${chartAction}`}><NavIcon id="team" className={iconClass} />Assign available people</Link>}</Stat>
            <div className={`rounded-2xl p-4 shadow-[var(--shadow-card)] ${over.length > 0 ? "bg-amber-50" : "bg-surface"}`}>
               <p className={`text-xs font-medium ${over.length > 0 ? "text-amber-700" : "text-slate-500"}`}>Over-allocated</p>
               <p className={`tabular mt-1 text-3xl font-bold tracking-tight ${over.length > 0 ? "text-amber-700" : "text-ink"}`}>{over.length}</p>
               {canManageAssignments && <a href="#overview-needs-action" className={`mt-3 ${chartAction}`}><NavIcon id="analytics" className={iconClass} />Review affected people</a>}
            </div>
         </div>

         <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
               <Card>
                  <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold text-ink">Allocated people by department</h2>{canManageDepartments && <Link href="/admin/departments" className={chartAction}><NavIcon id="building" className={iconClass} />Manage departments</Link>}</div>
                  <ul className="mt-3 space-y-3" data-testid="overview-departments">
                     {byDepartment.map(({ department, people, allocated }) => (
                        <li key={department.id}>
                           <div className="flex items-center justify-between text-sm">
                              {canManageDepartments ? <Link href={`/admin/departments/${department.id}`} className={recordLink}><NavIcon id="building" className={iconClass} />{department.name}</Link> : <span className="font-medium text-ink">{department.name}</span>}
                              <span className="text-xs text-slate-500">{allocated} of {people} people allocated</span>
                           </div>
                           <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${department.name}: ${allocated} of ${people} people allocated`}>
                              <div className={`h-full rounded-full ${toneOf("indigo").bar}`} style={{ width: `${people === 0 ? 0 : allocated / people * 100}%` }} />
                           </div>
                        </li>
                     ))}
                  </ul>
               </Card>
               <Card>
                  <div className="flex items-center justify-between">
                     <h2 className="text-lg font-semibold text-ink">Leaving in 30 days</h2>
                     <Link href="/resources/timeline" className="text-sm font-medium text-sky-700 hover:text-sky-900">Timeline</Link>
                  </div>
                  {leaving.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500">Nobody is scheduled to leave a project in the next 30 days.</p>
                  ) : (
                     <ul className="mt-3 divide-y divide-slate-100" data-testid="overview-leaving">
                        {leaving.map((a, index) => (
                           <li key={`${a.userId}-${index}`} className="flex flex-wrap items-center gap-2.5 py-3 text-sm">
                              <Avatar name={a.user.fullName} size={26} />
                              <Link href={`/resources/${a.userId}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{a.user.fullName}</Link>
                              <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{canOpenProjects ? <Link href={`/admin/projects/${a.project.id}`} className={recordLink}>{a.project.name}</Link> : a.project.name} · {a.plannedReleaseDate ? formatDayShort(a.plannedReleaseDate) : ""}{canManageAssignments && <Link href={`/resources/${a.userId}`} className={chartAction}><NavIcon id="calendar" className={iconClass} />Change release</Link>}</span>
                           </li>
                        ))}
                     </ul>
                  )}
               </Card>
            </div>

            <div className="space-y-4">
               <Card>
                  <div className="flex items-center justify-between gap-2">
                     <h2 className="text-lg font-semibold text-ink">Time off during assignments</h2>
                     <Link href="/resources/timeline" className="text-sm font-medium text-sky-700">Timeline</Link>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Approved time off in the next 30 days. Project assignments continue during the absence.</p>
                  {(canInspectLeave || canManageLeave) && <div className="mt-3 flex flex-wrap gap-2">{canInspectLeave && <Link href="/leave/team" className={chartAction}><NavIcon id="calendar" className={iconClass} />Open leave records</Link>}{canManageLeave && <Link href="/leave/approvals" className={chartAction}><NavIcon id="approvals" className={iconClass} />Manage leave approvals</Link>}</div>}
                  {timeOff.length === 0 ? <p className="mt-3 text-sm text-slate-500">No approved time off overlaps assignments in this view.</p> : (
                     <ul className="mt-3 divide-y divide-slate-100" data-testid="overview-time-off">
                        {timeOff.map(({ leave, person, projects }) => (
                           <li key={leave.id} className="py-3 text-sm">
                              <Link href={`/resources/${person.userId}`} className="font-medium text-ink hover:text-primary">{person.fullName}</Link>
                              <p className="mt-1 rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700">Time off · {leave.label}</p>
                              <p className="mt-2 flex flex-wrap gap-1 text-xs text-slate-500">{projects.map((project) => canOpenProjects ? <Link key={project.id} href={`/admin/projects/${project.id}`} className={recordLink}><NavIcon id="reports" className={iconClass} />{project.name}</Link> : <span key={project.id}>{project.name}</span>)}</p>
                              {canManageAssignments && <Link href={`/resources/${person.userId}`} className={`mt-2 ${chartAction}`}><NavIcon id="sliders" className={iconClass} />Manage assignments</Link>}
                           </li>
                        ))}
                     </ul>
                  )}
               </Card>
               <Card>
                  <h2 id="overview-needs-action" className="scroll-mt-24 text-lg font-semibold text-ink">Needs action</h2>
                  {over.length + waits.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500" data-testid="overview-clear">Nothing needs action for this view.</p>
                  ) : (
                     <ul className="mt-3 divide-y divide-slate-100" data-testid="overview-actions">
                        {over.map((row) => (
                           <li key={`o-${row.userId}`} className="flex items-center gap-2.5 py-2.5 text-sm">
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">Over</span>
                              <Link href={`/resources/${row.userId}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{row.fullName}</Link>
                              <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{row.totalAllocation}% allocated{canManageAssignments && <Link href={`/resources/${row.userId}`} className={chartAction}><NavIcon id="sliders" className={iconClass} />Edit allocations</Link>}</span>
                           </li>
                        ))}
                        {waits.map(({ person, days }) => (
                           <li key={`b-${person.id}`} className="flex items-center gap-2.5 py-2.5 text-sm">
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Bench</span>
                              <Link href={`/resources/${person.id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{person.fullName}</Link>
                              <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">waiting {days} days</span>
                           </li>
                        ))}
                     </ul>
                  )}
               </Card>
            </div>
         </div>
      </div>
   );
}
