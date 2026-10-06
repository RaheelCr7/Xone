import { requireUser, hasCapability } from "@/lib/auth";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { getFullForecast, type ForecastHorizon } from "@/lib/resourceForecastServer";
import { getDemandStats } from "@/lib/resourceRequests";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import NoAccess from "@/components/NoAccess";

const HORIZONS: { value: ForecastHorizon; label: string }[] = [
   { value: "TODAY", label: "Today" },
   { value: "7_DAYS", label: "+7 Days" },
   { value: "30_DAYS", label: "+30 Days" },
   { value: "60_DAYS", label: "+60 Days" },
   { value: "90_DAYS", label: "+90 Days" },
];

export default async function ResourceForecastPage({
   searchParams,
}: {
   searchParams: Promise<{ horizon?: string }>;
}) {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewForecast") || hasCapability(user, "canViewCapacity");
   if (!canView) return <NoAccess />;

   const { horizon } = await searchParams;
   const selectedHorizon = ((horizon?.toUpperCase() as ForecastHorizon) || "30_DAYS");

   const [forecast, demandStats] = await Promise.all([
      getFullForecast(selectedHorizon),
      getDemandStats(),
   ]);

   const { metrics, roleGaps, futureBench, futureConflicts, projectRisks, leaveOverlay } = forecast;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="forecast" />
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-ink">Resource Forecast</h1>
               <p className="mt-1 text-sm text-slate-500">
                  Forward-looking resource planning for {HORIZONS.find((h) => h.value === selectedHorizon)?.label || selectedHorizon}.
               </p>
            </div>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
               {HORIZONS.map((h) => (
                  <a
                     key={h.value}
                     href={`/admin/resource-forecast?horizon=${h.value}`}
                     className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                        selectedHorizon === h.value
                           ? "bg-surface text-ink shadow-sm"
                           : "text-slate-500 hover:text-slate-700"
                     }`}
                  >
                     {h.label}
                  </a>
               ))}
            </div>
         </div>

         {/* Top Metrics */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <StatCard dark label="Total Resources" value={metrics.totalResources} />
            <StatCard tint="green" label="Fully Allocated" value={metrics.fullyAllocated} />
            <StatCard tint="amber" label="Partial" value={metrics.partiallyAvailable} />
            <StatCard tint="purple" label="Bench" value={metrics.bench} />
            <StatCard tint="red" label="Overallocated" value={metrics.overallocated} />
         </div>

         <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">Available Capacity</p>
               <p className="mt-1 text-xl font-bold text-emerald-600">{metrics.totalAvailableCapacity}%</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Open Demand</p>
               <p className="mt-1 text-xl font-bold text-amber-600">{demandStats.totalResourcesRequested}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Unmet Demand</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{demandStats.unmetDemand}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Upcoming Releases</p>
               <p className="mt-1 text-xl font-bold text-sky-600">{projectRisks.reduce((s, p) => s + p.releasingResources.length, 0)}</p>
            </Card>
         </div>

         {/* Approved leave overlay (does not reduce the capacity figures above) */}
         <div className="mt-6" data-testid="forecast-leave-overlay">
            <h2 className="text-lg font-semibold text-ink">Approved leave in this window</h2>
            <p className="mt-1 text-xs text-slate-500">Shown as an overlay only. Leave is temporary and is not deducted from capacity, allocation or bench figures.</p>
            <Card className="mt-3 p-0">
               {leaveOverlay.people.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No approved leave in this window.</p> : (
                  <ul className="divide-y divide-slate-50">
                     {leaveOverlay.people.map((person) => (
                        <li key={person.userId} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span className="font-medium text-ink">{person.fullName}</span><span className="text-slate-500">{person.spans.join("; ")}</span></li>
                     ))}
                  </ul>
               )}
            </Card>
         </div>

         {/* Role Capacity Gaps */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-ink">Role Supply vs Demand</h2>
            <Card className="mt-3 overflow-x-auto p-0">
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3 text-center">Available Cap</th>
                        <th className="px-5 py-3 text-center">Demand</th>
                        <th className="px-5 py-3 text-center">Gap</th>
                        <th className="px-5 py-3 text-center">Headcount Gap</th>
                     </tr>
                  </thead>
                  <tbody>
                     {roleGaps.map((gap) => (
                        <tr key={gap.roleId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-ink">{gap.roleName}</td>
                           <td className="px-5 py-3 text-center">{gap.availableCapacity}%</td>
                           <td className="px-5 py-3 text-center">{gap.demand}%</td>
                           <td className="px-5 py-3 text-center">
                              <Badge variant={gap.gap >= 0 ? "success" : "danger"}>
                                 {gap.gap > 0 ? "+" : ""}{gap.gap}%
                              </Badge>
                           </td>
                           <td className="px-5 py-3 text-center">
                              <Badge variant={gap.headcountGap >= 0 ? "success" : "danger"}>
                                 {gap.headcountGap > 0 ? "+" : ""}{gap.headcountGap}
                              </Badge>
                           </td>
                        </tr>
                     ))}
                     {roleGaps.length === 0 && (
                        <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">No role data.</td></tr>
                     )}
                  </tbody>
               </table>
            </Card>
         </div>

         {/* Project Release Risk */}
         {projectRisks.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-ink">Project Capacity Risk</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Project</th>
                           <th className="px-5 py-3 text-center">Current Cap</th>
                           <th className="px-5 py-3 text-center">Releasing</th>
                           <th className="px-5 py-3 text-center">Remaining</th>
                           <th className="px-5 py-3 text-center">Reduction</th>
                           <th className="px-5 py-3">Resources</th>
                        </tr>
                     </thead>
                     <tbody>
                        {projectRisks.map((risk) => (
                           <tr key={risk.projectId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                              <td className="px-5 py-3 font-medium text-ink">{risk.projectName}</td>
                              <td className="px-5 py-3 text-center">{risk.currentCapacity}%</td>
                              <td className="px-5 py-3 text-center">{risk.releasingCapacity}%</td>
                              <td className="px-5 py-3 text-center">{risk.remainingCapacity}%</td>
                              <td className="px-5 py-3 text-center">
                                 <Badge variant={risk.isHighRisk ? "danger" : "warning"}>
                                    -{risk.reductionPercent}%
                                 </Badge>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                 {risk.releasingResources.length} releasing
                              </td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}

         {/* Future Bench */}
         {futureBench.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-ink">Future Bench</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Resource</th>
                           <th className="px-5 py-3">Current Project</th>
                           <th className="px-5 py-3">Bench From</th>
                           <th className="px-5 py-3">Skills</th>
                        </tr>
                     </thead>
                     <tbody>
                        {futureBench.map((entry) => (
                           <tr key={entry.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                              <td className="px-5 py-3">
                                 <div className="flex items-center gap-2">
                                    <Avatar name={entry.fullName} size={24} />
                                    <span className="font-medium text-ink">{entry.fullName}</span>
                                 </div>
                              </td>
                              <td className="px-5 py-3 text-slate-500">{entry.currentProject ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{entry.benchFrom.toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-xs text-slate-500">{entry.skills.join(", ") || "—"}</td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}

         {/* Future Overallocation */}
         {futureConflicts.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-ink">Future Allocation Conflicts</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Resource</th>
                           <th className="px-5 py-3">Period</th>
                           <th className="px-5 py-3 text-center">Allocation</th>
                           <th className="px-5 py-3 text-center">Excess</th>
                           <th className="px-5 py-3">Projects</th>
                        </tr>
                     </thead>
                     <tbody>
                        {futureConflicts.map((conflict) => (
                           <tr key={conflict.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                              <td className="px-5 py-3 font-medium text-ink">{conflict.fullName}</td>
                              <td className="px-5 py-3 text-slate-500">{conflict.period}</td>
                              <td className="px-5 py-3 text-center font-medium text-rose-600">{conflict.totalAllocation}%</td>
                              <td className="px-5 py-3 text-center">
                                 <Badge variant="danger">+{conflict.excess}%</Badge>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                 {conflict.projects.map((p) => `${p.name} (${p.allocation}%)`).join(", ")}
                              </td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}
      </div>
   );
}
