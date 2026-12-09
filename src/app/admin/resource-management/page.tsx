import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { getFullForecast } from "@/lib/resourceForecastServer";
import { getResourceDashboardStats } from "@/lib/resourceBoard";
import { getDemandStats } from "@/lib/resourceRequests";
import { getDemandSkillGaps } from "@/lib/resourceCandidateScoring";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import { prisma } from "@/lib/prisma";
import { getLeaveOverlay } from "@/lib/leave/resourceOverlay";
import { formatDayShort } from "@/lib/leave/leaveRules";
import NoAccess from "@/components/NoAccess";

export default async function ResourceManagementHomePage() {
   const user = await requireUser();
   // Organization-wide cockpit: a Team Lead or Development Manager (canViewResources) sees their own resources elsewhere, not this.
   const canView = hasCapability(user, "canViewAllResources") || hasCapability(user, "canViewForecast");
   if (!canView) return <NoAccess />;

   const [forecast, dashboardStats, demandStats, skillGaps] = await Promise.all([
      getFullForecast("30_DAYS"),
      getResourceDashboardStats(),
      getDemandStats(),
      getDemandSkillGaps(),
   ]);

   const { metrics, futureConflicts, projectRisks } = forecast;

   const people = await withAutomaticRelations(await prisma.user.findMany({ where: { isActive: true, role: { isNot: null } }, select: userRef }));
   const overlay = await getLeaveOverlay(people.map((person) => person.id));
   const nameOf = new Map(people.map((person) => [person.id, person.fullName]));
   const onLeave = people.filter((person) => overlay.get(person.id)?.status === "ON_LEAVE");
   const partial = people.filter((person) => overlay.get(person.id)?.status === "PARTIAL");
   const upcomingLeave = people.filter((person) => overlay.get(person.id)?.upcoming);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="cockpit" />
         <h1 className="text-3xl font-bold text-ink">Resource Management</h1>
         <p className="mt-1 text-sm text-slate-500">
            Organization-wide resource planning and management cockpit.
         </p>

         {/* Top Metrics */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <StatCard dark label="Total Resources" value={dashboardStats.totalResources} />
            <StatCard tint="green" label="Fully Allocated" value={dashboardStats.fullyAllocated} />
            <StatCard tint="amber" label="Partially Available" value={dashboardStats.partiallyAvailable} />
            <StatCard tint="purple" label="Bench" value={dashboardStats.bench} />
            <StatCard tint="red" label="Overallocated" value={dashboardStats.overallocated} />
         </div>

         <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">Upcoming Releases (30d)</p>
               <p className="mt-1 text-xl font-bold text-sky-600">{dashboardStats.upcomingReleases}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Open Requests</p>
               <p className="mt-1 text-xl font-bold text-amber-600">{demandStats.openRequests}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Critical Requests</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{demandStats.criticalRequests}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Unmet Demand</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{demandStats.unmetDemand}</p>
            </Card>
         </div>

         <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3" data-testid="leave-overview">
            <Card>
               <p className="text-sm font-medium text-slate-500">On leave today</p>
               <p className="mt-1 text-xl font-bold text-rose-600" data-testid="overview-on-leave">{onLeave.length}</p>
               <p className="mt-1 text-xs text-slate-500">{onLeave.map((person) => person.fullName).join(", ") || "Nobody"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Partially available today (half day)</p>
               <p className="mt-1 text-xl font-bold text-amber-600" data-testid="overview-partial">{partial.length}</p>
               <p className="mt-1 text-xs text-slate-500">{partial.map((person) => person.fullName).join(", ") || "Nobody"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Leave starting in the next 14 days</p>
               <p className="mt-1 text-xl font-bold text-sky-600" data-testid="overview-upcoming">{upcomingLeave.length}</p>
               <p className="mt-1 text-xs text-slate-500">{upcomingLeave.map((person) => `${nameOf.get(person.id)} (${formatDayShort(overlay.get(person.id)!.upcoming!.startDate)})`).join(", ") || "Nobody"}</p>
            </Card>
         </div>

         {/* Attention Required */}
         {(futureConflicts.length > 0 || projectRisks.filter(p => p.isHighRisk).length > 0 || metrics.overallocated > 0) && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-ink">Attention Required</h2>
               <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {metrics.overallocated > 0 && (
                     <Card className="border-l-4 border-l-rose-500">
                        <p className="text-sm font-medium text-rose-700">Overallocated Resources</p>
                        <p className="mt-1 text-xs text-slate-500">{metrics.overallocated} resources exceed 100% allocation.</p>
                        <Link href="/resources?filter=overallocated" className="mt-2 text-xs font-medium text-sky-600 hover:text-sky-800">View →</Link>
                     </Card>
                  )}
                  {futureConflicts.length > 0 && (
                     <Card className="border-l-4 border-l-amber-500">
                        <p className="text-sm font-medium text-amber-700">Future Allocation Conflicts</p>
                        <p className="mt-1 text-xs text-slate-500">{futureConflicts.length} overlapping assignments detected.</p>
                        <Link href="/admin/resource-demand/analytics" className="mt-2 text-xs font-medium text-sky-600 hover:text-sky-800">View →</Link>
                     </Card>
                  )}
                  {projectRisks.filter((p: any) => p.isHighRisk).length > 0 && (
                     <Card className="border-l-4 border-l-rose-500">
                        <p className="text-sm font-medium text-rose-700">Project Capacity Risk</p>
                        <p className="mt-1 text-xs text-slate-500">{projectRisks.filter((p: any) => p.isHighRisk).length} projects losing &gt;25% capacity.</p>
                        <Link href="/admin/resource-forecast?horizon=30_DAYS" className="mt-2 text-xs font-medium text-sky-600 hover:text-sky-800">View →</Link>
                     </Card>
                  )}
                  {demandStats.criticalRequests > 0 && (
                     <Card className="border-l-4 border-l-rose-500">
                        <p className="text-sm font-medium text-rose-700">Critical Resource Requests</p>
                        <p className="mt-1 text-xs text-slate-500">{demandStats.criticalRequests} critical requests pending.</p>
                        <Link href="/admin/resource-demand" className="mt-2 text-xs font-medium text-sky-600 hover:text-sky-800">View →</Link>
                     </Card>
                  )}
                  {skillGaps.length > 0 && (
                     <Card className="border-l-4 border-l-amber-500">
                        <p className="text-sm font-medium text-amber-700">Skill Shortages</p>
                        <p className="mt-1 text-xs text-slate-500">{skillGaps.length} skills with unmet demand.</p>
                        <Link href="/admin/skills/matrix" className="mt-2 text-xs font-medium text-sky-600 hover:text-sky-800">View →</Link>
                     </Card>
                  )}
               </div>
            </div>
         )}

         {/* Quick Links */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-ink">Quick Navigation</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
               <Link href="/resources" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Allocation Board</Link>
               <Link href="/resources/bench" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Bench</Link>
               <Link href="/resources/upcoming-releases" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Upcoming Releases</Link>
               <Link href="/admin/projects" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Projects</Link>
               <Link href="/admin/resource-demand" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Resource Demand</Link>
               <Link href="/admin/resource-forecast" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Forecast</Link>
               <Link href="/admin/skills/matrix" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Skills Matrix</Link>
               <Link href="/admin/import" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-ink transition hover:bg-slate-100">Import Data</Link>
            </div>
         </div>
      </div>
   );
}
