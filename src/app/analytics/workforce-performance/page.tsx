import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { executeCrossModuleQuery, type CrossModuleFilter } from "@/lib/insights/crossModuleAnalytics";
import type { UtilizationStatus } from "@/generated/prisma/client";
import type { WarningStatus } from "@/lib/warnings";
import { getResourceScope } from "@/lib/authorization";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Link from "next/link";
import NoAccess from "@/components/NoAccess";

export default async function WorkforcePerformancePage({
   searchParams,
}: {
   searchParams: Promise<{
      allocationState?: string;
      benchOnly?: string;
      overallocatedOnly?: string;
      minAvailable?: string;
      performanceStatus?: string;
      skillId?: string;
      projectId?: string;
   }>;
}) {
   const user = await requireUser();
   const showLevel = canViewStaffLevel(user);
   const canView = hasCapability(user, "canViewPerformanceSummary") && (hasCapability(user, "canViewResources") || hasCapability(user, "canViewForecast"));
   if (!canView) return <NoAccess />;

   const sp = await searchParams;

   // Build filters from query params
   const filters: CrossModuleFilter = {};
   if (sp.allocationState && ["BENCH", "PARTIALLY_AVAILABLE", "FULLY_ALLOCATED", "OVERALLOCATED"].includes(sp.allocationState)) filters.allocationStates = [sp.allocationState as UtilizationStatus];
   if (sp.benchOnly === "true") filters.benchOnly = true;
   if (sp.overallocatedOnly === "true") filters.overallocatedOnly = true;
   if (sp.minAvailable) filters.minAvailableCapacity = Number(sp.minAvailable);
   if (sp.performanceStatus && ["ON_TRACK", "CAUTION", "REVIEW_TRIGGERED", "NO_DATA"].includes(sp.performanceStatus)) filters.performanceStatuses = [sp.performanceStatus as WarningStatus];
   if (sp.projectId && Number.isSafeInteger(Number(sp.projectId)) && Number(sp.projectId) > 0) filters.projectIds = [Number(sp.projectId)];
   if (sp.skillId && Number.isSafeInteger(Number(sp.skillId)) && Number(sp.skillId) > 0) filters.skillIds = [Number(sp.skillId)];

   // Get scope
   const scopeUserIds = await getResourceScope(user);

   const { results, summary, departmentBreakdown, availability } = await executeCrossModuleQuery(filters, scopeUserIds, user);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Workforce Analytics</h1>
         <p className="mt-1 text-sm text-slate-500">Cross-module analysis of workforce allocation and performance.</p>
         {Object.entries(availability).filter(([, result]) => result.status === "UNAVAILABLE").map(([module, result]) => (
            <p key={module} role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{module}: {result.status === "UNAVAILABLE" ? result.reason : ""}</p>
         ))}

         {/* Active Filters */}
         {(sp.allocationState || sp.benchOnly || sp.overallocatedOnly || sp.minAvailable || sp.performanceStatus || sp.skillId || sp.projectId) && (
            <div className="mt-4 flex flex-wrap gap-2">
               <span className="text-xs text-slate-400">Active Filters:</span>
               {sp.allocationState && <Badge variant="neutral">Allocation: {sp.allocationState}</Badge>}
               {sp.benchOnly === "true" && <Badge variant="neutral">Bench Only</Badge>}
               {sp.overallocatedOnly === "true" && <Badge variant="neutral">Overallocated</Badge>}
               {sp.minAvailable && <Badge variant="neutral">Min Available: {sp.minAvailable}%</Badge>}
               {sp.performanceStatus && <Badge variant="neutral">Performance: {sp.performanceStatus}</Badge>}
               {filters.skillIds && <Badge variant="neutral">Skill ID: {filters.skillIds[0]}</Badge>}
               {filters.projectIds && <Badge variant="neutral">Project ID: {filters.projectIds[0]}</Badge>}
            </div>
         )}

         {/* Summary */}
         {summary && <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
            <StatCard dark label="Matching" value={`${summary.matchingResources}/${summary.totalResources}`} />
            <StatCard tint="green" label="Avg Allocation" value={`${summary.avgAllocation}%`} />
            <StatCard tint="purple" label="Bench" value={summary.benchCount} />
            <StatCard tint="red" label="Overallocated" value={summary.overallocatedCount} />
            <StatCard tint="amber" label="Avg KPI" value={availability.performance.status === "UNAVAILABLE" ? "Unavailable" : summary.avgKpi === null ? "—" : `${summary.avgKpi}%`} />
         </div>}

         {summary && <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">On Track</p>
               <p className="mt-1 text-xl font-bold text-emerald-600">{summary.onTrackCount}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Caution</p>
               <p className="mt-1 text-xl font-bold text-amber-600">{summary.cautionCount}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Review Triggered</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{summary.reviewTriggeredCount}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Available Capacity</p>
               <p className="mt-1 text-xl font-bold text-sky-600">{summary.totalAvailableCapacity}%</p>
            </Card>
         </div>}

         {/* Results Table */}
         <Card className="mt-6 overflow-x-auto p-0">
            <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Results</h2>
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3">Projects</th>
                     <th className="px-5 py-3 text-center">Allocation</th>
                     <th className="px-5 py-3 text-center">Available</th>
                     <th className="px-5 py-3">Next Release</th>
                     <th className="px-5 py-3 text-center">KPI</th>
                     <th className="px-5 py-3">Status</th>
                  </tr>
               </thead>
               <tbody>
                  {results.map((r) => (
                     <tr key={r.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3">
                           <Link href={`/resources/${r.userId}`} className="font-medium text-sky-600 hover:text-sky-800">{r.fullName}</Link>
                        </td>
                        <td className="px-5 py-3 text-slate-500">{(showLevel ? r.roleName : r.jobTitle) ?? "—"}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{r.currentProjects.map((p) => `${p.name} (${p.allocation}%)`).join(", ") || "—"}</td>
                        <td className="px-5 py-3 text-center font-medium">{r.totalAllocation}%</td>
                        <td className="px-5 py-3 text-center">{r.availableCapacity}%</td>
                        <td className="px-5 py-3 text-slate-500">{r.upcomingRelease ? `${r.upcomingRelease.projectName} (${r.upcomingRelease.date.toLocaleDateString()})` : "—"}</td>
                        <td className="px-5 py-3 text-center">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : r.kpiScore ?? "—"}</td>
                        <td className="px-5 py-3">
                           {r.attentionFlags.length > 0 ? (
                              <div className="flex gap-1">
                                 {r.attentionFlags.map((flag) => (
                                    <Badge key={flag} variant={flag.includes("Overallocated") ? "danger" : "warning"} className="!text-[10px]">{flag}</Badge>
                                 ))}
                              </div>
                           ) : (
                              <Badge variant="success">{availability.performance.status === "UNAVAILABLE" ? "Resource OK" : "OK"}</Badge>
                           )}
                        </td>
                     </tr>
                  ))}
                  {results.length === 0 && (
                     <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">{summary ? "No resources match the current filters." : "Analytics data is unavailable."}</td></tr>
                  )}
               </tbody>
            </table>
         </Card>

         {/* Department Breakdown */}
         {departmentBreakdown.length > 0 && (
            <Card className="mt-6 overflow-x-auto p-0">
               <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Department Breakdown</h2>
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Department</th>
                        <th className="px-5 py-3 text-center">Resources</th>
                        <th className="px-5 py-3 text-center">Avg Allocation</th>
                        <th className="px-5 py-3 text-center">Available</th>
                        <th className="px-5 py-3 text-center">Avg KPI</th>
                     </tr>
                  </thead>
                  <tbody>
                     {departmentBreakdown.map((dept) => (
                        <tr key={dept.departmentName} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{dept.departmentName}</td>
                           <td className="px-5 py-3 text-center">{dept.resources}</td>
                           <td className="px-5 py-3 text-center">{dept.avgAllocation}%</td>
                           <td className="px-5 py-3 text-center">{dept.availableCapacity}%</td>
                           <td className="px-5 py-3 text-center">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : dept.avgKpi ?? "—"}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </Card>
         )}
      </div>
   );
}
