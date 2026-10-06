import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getBenchUsers } from "@/lib/resourceBench";
import { getUnitOptions } from "@/lib/units";
import NoAccess from "@/components/NoAccess";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import PageHeader from "@/components/screen/PageHeader";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { Stat, toneOf } from "@/components/UnitsBits";
import { formatDayShort } from "@/lib/leave/leaveRules";
import { localCalendarDay, formatCalendarDay, parseCalendarDay, daysBetween } from "@/lib/leave/leaveRules";

const LONG_WAIT_DAYS = 14;

export default async function ResourceOverviewPage({ searchParams }: { searchParams: Promise<{ unit?: string; department?: string }> }) {
   const user = await requireUser();
   if (!hasCapability(user, "canViewResources") && !hasCapability(user, "canViewAllResources")) return <NoAccess />;
   const sp = await searchParams;
   const unitFilter = sp.unit && Number.isInteger(Number(sp.unit)) ? Number(sp.unit) : null;
   const departmentFilter = sp.department && Number.isInteger(Number(sp.department)) ? Number(sp.department) : null;

   const [{ rows: allRows }, allBench, units] = await Promise.all([getAllocationBoard(user), getBenchUsers(user), getUnitOptions()]);
   const inFilter = (row: { unitId: number | null; departmentId: number | null }) => (unitFilter === null || row.unitId === unitFilter) && (departmentFilter === null || row.departmentId === departmentFilter);
   const rows = allRows.filter(inFilter);
   const bench = allBench.filter(inFilter);
   const ids = new Set(rows.map((row) => row.userId));

   const today = new Date();
   const horizon = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
   const leaving = (await prisma.projectResourceAssignment.findMany({
      where: { userId: { in: [...ids] }, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] }, plannedReleaseDate: { gt: today, lte: horizon } },
      select: { userId: true, plannedReleaseDate: true, user: { select: { fullName: true } }, project: { select: { name: true } } },
      orderBy: { plannedReleaseDate: "asc" },
      take: 8,
   })).filter((a) => a.plannedReleaseDate);

   const average = rows.length === 0 ? 0 : Math.round(rows.reduce((sum, row) => sum + row.totalAllocation, 0) / rows.length);
   const over = rows.filter((row) => row.status === "OVERALLOCATED");
   const todayIso = formatCalendarDay(localCalendarDay(today));
   const waits = bench
      .map((person) => ({ person, days: person.benchSince ? daysBetween(parseCalendarDay(person.benchSince), parseCalendarDay(todayIso)) : null }))
      .filter((w): w is { person: (typeof bench)[number]; days: number } => w.days !== null && w.days > LONG_WAIT_DAYS)
      .sort((a, b) => b.days - a.days);

   const byUnit = units.map((unit) => {
      const members = allRows.filter((row) => row.unitId === unit.id && (departmentFilter === null || row.departmentId === departmentFilter));
      return { unit, people: members.length, percent: members.length === 0 ? 0 : Math.round(members.reduce((sum, row) => sum + row.totalAllocation, 0) / members.length) };
   });

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="overview" />
         <PageHeader title="Resources overview" subtitle="Where people are, who is free, and what needs your attention." />

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="overview-stats">
            <Stat label="People" value={rows.length} />
            <Stat label="Allocated" value={`${average}%`} />
            <Stat label="On bench" value={bench.length} />
            <div className={`rounded-2xl p-4 shadow-[var(--shadow-card)] ${over.length > 0 ? "bg-amber-50" : "bg-surface"}`}>
               <p className={`text-xs font-medium ${over.length > 0 ? "text-amber-700" : "text-slate-500"}`}>Over-allocated</p>
               <p className={`tabular mt-1 text-3xl font-bold tracking-tight ${over.length > 0 ? "text-amber-700" : "text-ink"}`}>{over.length}</p>
            </div>
         </div>

         <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
               <Card>
                  <h2 className="text-lg font-semibold text-ink">Utilisation by unit</h2>
                  <ul className="mt-3 space-y-3" data-testid="overview-units">
                     {byUnit.map(({ unit, people, percent }) => (
                        <li key={unit.id}>
                           <div className="flex items-center justify-between text-sm">
                              <span className="font-medium text-ink">{unit.name}</span>
                              <span className="text-xs text-slate-500">{people} people · {percent}%</span>
                           </div>
                           <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${unit.name} ${percent}% allocated`}>
                              <div className={`h-full rounded-full ${toneOf(unit.tone).bar}`} style={{ width: `${Math.min(100, percent)}%` }} />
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
                           <li key={`${a.userId}-${index}`} className="flex items-center gap-2.5 py-2 text-sm">
                              <Avatar name={a.user.fullName} size={26} />
                              <Link href={`/resources/${a.userId}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{a.user.fullName}</Link>
                              <span className="shrink-0 text-xs text-slate-500">{a.project.name} · {a.plannedReleaseDate ? formatDayShort(a.plannedReleaseDate) : ""}</span>
                           </li>
                        ))}
                     </ul>
                  )}
               </Card>
            </div>

            <Card>
               <h2 className="text-lg font-semibold text-ink">Needs action</h2>
               {over.length + waits.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500" data-testid="overview-clear">Nothing needs action for this view.</p>
               ) : (
                  <ul className="mt-3 divide-y divide-slate-100" data-testid="overview-actions">
                     {over.map((row) => (
                        <li key={`o-${row.userId}`} className="flex items-center gap-2.5 py-2.5 text-sm">
                           <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">Over</span>
                           <Link href={`/resources/${row.userId}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{row.fullName}</Link>
                           <span className="shrink-0 text-xs text-slate-500">{row.totalAllocation}% allocated</span>
                        </li>
                     ))}
                     {waits.map(({ person, days }) => (
                        <li key={`b-${person.id}`} className="flex items-center gap-2.5 py-2.5 text-sm">
                           <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Bench</span>
                           <Link href={`/resources/${person.id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary">{person.fullName}</Link>
                           <span className="shrink-0 text-xs text-slate-500">waiting {days} days</span>
                        </li>
                     ))}
                  </ul>
               )}
            </Card>
         </div>
      </div>
   );
}
