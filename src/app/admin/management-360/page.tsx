/* eslint-disable @typescript-eslint/no-explicit-any */
import { requireUser, hasCapability } from "@/lib/auth";
import { getManagement360 } from "@/lib/insights/management360";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Link from "next/link";
import { getOperationsSnapshot } from "@/lib/insights/operationsSnapshot";

export default async function Management360Page() {
   const user = await requireUser();
   const canView = hasCapability(user, "canManagePerformance") && (hasCapability(user, "canViewForecast") || hasCapability(user, "canViewCapacity"));
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const [{ summary, attentionItems, departmentBreakdown, availability }, operations] = await Promise.all([getManagement360(user), getOperationsSnapshot()]);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Management 360</h1>
         <p className="mt-1 text-sm text-slate-500">Organization-wide workforce and performance cockpit.</p>
         {Object.entries(availability).filter(([, result]) => result.status === "UNAVAILABLE").map(([module, result]) => (
            <p key={module} role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{module}: {result.status === "UNAVAILABLE" ? result.reason : ""}</p>
         ))}

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
            <StatCard dark label="Total Resources" value={summary.workforce.totalResources} />
            <StatCard tint="purple" label="Bench" value={summary.workforce.bench ?? "Unavailable"} />
            <StatCard tint="red" label="Overallocated" value={summary.workforce.overallocated ?? "Unavailable"} />
            <StatCard tint="amber" label="Open Requests" value={summary.demand.openRequests ?? "Unavailable"} />
            <StatCard tint="red" label="Critical Demand" value={summary.demand.criticalRequests ?? "Unavailable"} />
         </div>

         <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">Org KPI Average</p>
               <p className="mt-1 text-xl font-bold text-[#16213e]">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : summary.performance.orgKpiAverage === null ? "—" : `${summary.performance.orgKpiAverage}%`}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">On Track</p>
               <p className="mt-1 text-xl font-bold text-emerald-600">{summary.performance.onTrack ?? "Unavailable"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Caution</p>
               <p className="mt-1 text-xl font-bold text-amber-600">{summary.performance.caution ?? "Unavailable"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Review Triggered</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{summary.performance.reviewTriggered ?? "Unavailable"}</p>
            </Card>
         </div>

         <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="management-operations">
            <Card>
               <p className="text-sm font-medium text-slate-500">Shared across projects</p>
               <p className="mt-1 text-xl font-bold text-amber-600" data-testid="ops-shared">{operations.shared.status === "AVAILABLE" ? operations.shared.data.shared : "Unavailable"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">On leave today</p>
               <p className="mt-1 text-xl font-bold text-rose-600" data-testid="ops-on-leave">{operations.leave.status === "AVAILABLE" ? operations.leave.data.onLeaveToday : "Unavailable"}</p>
               {operations.leave.status === "AVAILABLE" && <p className="text-xs text-slate-500">{operations.leave.data.partialToday} half day &middot; {operations.leave.data.startingSoon} starting within 14 days</p>}
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Projects blocked</p>
               <p className="mt-1 text-xl font-bold text-rose-600" data-testid="ops-blocked">{operations.readiness.status === "AVAILABLE" ? operations.readiness.data.blocked : "Unavailable"}</p>
               {operations.readiness.status === "AVAILABLE" && <p className="text-xs text-slate-500">of {operations.readiness.data.projects} &middot; <Link href="/admin/project-readiness" className="font-medium text-sky-700">readiness</Link></p>}
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Assignments without a Team Lead</p>
               <p className="mt-1 text-xl font-bold text-rose-600" data-testid="ops-missing-tl">{operations.readiness.status === "AVAILABLE" ? operations.readiness.data.missingTeamLeadAssignments : "Unavailable"}</p>
            </Card>
         </div>
         {[operations.shared, operations.leave, operations.readiness].filter((part) => part.status === "UNAVAILABLE").map((part, i) => (
            <p key={i} role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{part.status === "UNAVAILABLE" ? part.reason : ""}</p>
         ))}

         {attentionItems.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Attention Required</h2>
               <div className="mt-3 space-y-2">
                  {attentionItems.map((item: any, i: number) => (
                     <div key={i} className={`rounded-xl px-4 py-3 ${
                        item.severity === "CRITICAL" ? "bg-rose-50 border-l-4 border-l-rose-500" :
                        item.severity === "WARNING" ? "bg-amber-50 border-l-4 border-l-amber-500" :
                        "bg-sky-50 border-l-4 border-l-sky-500"
                     }`}>
                        <div className="flex items-center justify-between">
                           <p className="text-sm font-medium text-slate-700">{item.message}</p>
                           <div className="flex gap-2">
                              <Badge variant="neutral">{item.category}</Badge>
                              <Badge variant={item.severity === "CRITICAL" ? "danger" : item.severity === "WARNING" ? "warning" : "neutral"}>{item.severity}</Badge>
                           </div>
                        </div>
                     </div>
                  ))}
               </div>
            </div>
         )}

         {departmentBreakdown.length > 0 && (
            <Card className="mt-6 overflow-x-auto p-0">
               <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Department Breakdown</h2>
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Department</th>
                        <th className="px-5 py-3 text-center">Resources</th>
                        <th className="px-5 py-3 text-center">Avg KPI</th>
                     </tr>
                  </thead>
                  <tbody>
                     {departmentBreakdown.map((dept) => (
                        <tr key={dept.departmentName} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{dept.departmentName}</td>
                           <td className="px-5 py-3 text-center">{dept.resources}</td>
                           <td className="px-5 py-3 text-center">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : dept.avgKpi ?? "—"}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </Card>
         )}

         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Quick Navigation</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
               <Link href="/resources" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-[#16213e] transition hover:bg-slate-100">Allocation Board</Link>
               <Link href="/resources/bench" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-[#16213e] transition hover:bg-slate-100">Bench</Link>
               <Link href="/admin/resource-demand" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-[#16213e] transition hover:bg-slate-100">Resource Demand</Link>
               <Link href="/admin/resource-forecast" className="rounded-xl bg-slate-50 p-4 text-center text-sm font-medium text-[#16213e] transition hover:bg-slate-100">Forecast</Link>
            </div>
         </div>
      </div>
   );
}
