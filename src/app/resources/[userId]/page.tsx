import { requireUser, canViewStaffLevel } from "@/lib/auth";
import { getAuthorizedResourceContext, getAuthorizedResourceHistory } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import Link from "next/link";
import { available } from "@/lib/insights/availability";

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   RELEASE_SCHEDULED: "Release Scheduled",
   RELEASED: "Released",
   CANCELLED: "Cancelled",
};

const TREND_LABEL: Record<string, string> = {
   improving: "↑ Improving",
   declining: "↓ Declining",
   stable: "→ Stable",
   no_data: "No data",
};

export default async function Resource360Page({ params }: { params: Promise<{ userId: string }> }) {
   const currentUser = await requireUser();
   const showLevel = canViewStaffLevel(currentUser);
   const { userId } = await params;
   const uid = Number(userId);

   // Load data concurrently from public contracts
   const [resourceResult, performanceResult, skillResult, historyResult] = await Promise.all([
      available(() => getAuthorizedResourceContext(currentUser, uid), "Resource data could not be loaded."),
      available(() => getAuthorizedPerformanceSummary(currentUser, uid), "Performance data could not be loaded."),
      available(() => getAuthorizedUserSkills(currentUser, uid), "Skills could not be loaded."),
      available(() => getAuthorizedResourceHistory(currentUser, uid), "Assignment history could not be loaded."),
   ]);
   if (resourceResult.status === "UNAVAILABLE") return <div role="status" className="p-8 text-amber-800">{resourceResult.reason}</div>;
   const resourceCtx = resourceResult.data;
   const performanceSummary = performanceResult.status === "AVAILABLE" ? performanceResult.data : null;
   const skills = skillResult.status === "AVAILABLE" ? skillResult.data : [];
   const history = historyResult.status === "AVAILABLE" ? historyResult.data : [];

   if (!resourceCtx) return <div className="p-8 text-slate-500">User not found.</div>;

   const activeAssignments = resourceCtx.currentAssignments.filter((a) => a.status !== "RELEASED" && a.status !== "CANCELLED");
   const futureAssignments = resourceCtx.futureAssignments;
   const currentIds = new Set([...activeAssignments, ...futureAssignments].map((a) => a.assignmentId));
   // History: everything that is neither current nor upcoming and was not cancelled.
   const releasedAssignments = history.filter((h) => !currentIds.has(h.assignmentId) && h.status !== "CANCELLED");

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         {[performanceResult, skillResult, historyResult].filter((result) => result.status === "UNAVAILABLE").map((result) => result.status === "UNAVAILABLE" && <p key={result.reason} role="status" className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{result.reason}</p>)}
         {/* Identity Header */}
         <div className="flex items-center gap-4">
            <Avatar name={resourceCtx.fullName} size={56} />
            <div className="flex-1">
               <h1 className="text-3xl font-bold text-[#16213e]">{resourceCtx.fullName}</h1>
               <p className="mt-1 text-sm text-slate-500">
                  {(showLevel ? resourceCtx.roleName : resourceCtx.jobTitle) ?? "—"}
                  {resourceCtx.departmentName && <span> &middot; {resourceCtx.departmentName}</span>}
               </p>
            </div>
            {performanceSummary && (
               <div className="text-right">
                  <p className="text-xs text-slate-400">Current KPI</p>
                  <p className="text-2xl font-bold text-[#16213e]">{performanceSummary.currentScore ?? "—"}%</p>
               </div>
            )}
         </div>

         {/* Summary Cards */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard dark label="Total Allocation" value={`${resourceCtx.totalAllocation}%`} />
            <StatCard tint="green" label="Available Capacity" value={`${resourceCtx.availableCapacity}%`} />
            <StatCard
               tint={resourceCtx.allocationStatus === "OVERALLOCATED" ? "red" : resourceCtx.allocationStatus === "BENCH" ? "purple" : resourceCtx.allocationStatus === "FULLY_ALLOCATED" ? "green" : "amber"}
               label="Status"
               value={resourceCtx.isShared ? `${resourceCtx.allocationStatus.replace(/_/g, " ")} · Shared` : resourceCtx.allocationStatus.replace(/_/g, " ")}
            />
            <StatCard
               tint={performanceSummary?.warningStatus === "ON_TRACK" ? "green" : performanceSummary?.warningStatus === "REVIEW_TRIGGERED" ? "red" : "amber"}
               label="KPI Status"
               value={performanceSummary?.warningStatus === "ON_TRACK" ? "On Track" : performanceSummary?.warningStatus === "NO_DATA" ? "No Data" : performanceSummary?.warningStatus === "CAUTION" ? "Caution" : performanceSummary?.warningStatus === "REVIEW_TRIGGERED" ? "Review" : "—"}
            />
         </div>

         {/* Performance Summary */}
         {performanceSummary && (
            <Card className="mt-6">
               <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#16213e]">Performance Summary</h2>
                  <Link href={`/me`} className="text-xs font-medium text-sky-600 hover:text-sky-800">View Full Performance →</Link>
               </div>
               <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                     <p className="text-xs text-slate-400">Current Score</p>
                     <p className="text-lg font-bold text-[#16213e]">{performanceSummary.currentScore ?? "—"}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Previous Score</p>
                     <p className="text-lg font-bold text-slate-600">{performanceSummary.previousScore ?? "—"}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Trend</p>
                     <p className="text-lg font-medium text-slate-600">{TREND_LABEL[performanceSummary.trend] ?? "—"}</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Warning Status</p>
                     <Badge variant={performanceSummary.warningStatus === "ON_TRACK" ? "success" : performanceSummary.warningStatus === "REVIEW_TRIGGERED" ? "danger" : "warning"}>
                        {performanceSummary.warningStatus === "ON_TRACK" ? "On Track" : performanceSummary.warningStatus === "NO_DATA" ? "No Data" : performanceSummary.warningStatus === "CAUTION" ? "Caution" : performanceSummary.warningStatus === "REVIEW_TRIGGERED" ? "Review Triggered" : "—"}
                     </Badge>
                  </div>
               </div>

               {/* Performance Trend Chart */}
               {performanceSummary.weeklyTrend.length > 0 && (
                  <div className="mt-4">
                     <p className="text-xs text-slate-400">Trend (Last 12 Weeks)</p>
                     <div className="mt-2 flex items-end gap-1">
                        {performanceSummary.weeklyTrend.slice(-12).map((point, i) => (
                           <div key={i} className="flex flex-1 flex-col items-center gap-1">
                              <div className="w-full rounded-t bg-gradient-to-t from-sky-500 to-teal-400" style={{ height: `${Math.max(4, point.percent)}px` }} />
                              <span className="text-[10px] text-slate-400">{point.isoWeek}</span>
                           </div>
                        ))}
                     </div>
                  </div>
               )}
            </Card>
         )}

         {/* Current Assignments */}
         <Card className="mt-6 overflow-x-auto p-0">
            <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Current Assignments</h2>
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Project</th>
                     <th className="px-5 py-3">Development Manager</th>
                     <th className="px-5 py-3">Team Lead</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3 text-center">Allocation</th>
                     <th className="px-5 py-3">Start</th>
                     <th className="px-5 py-3">Planned release</th>
                     <th className="px-5 py-3">Actual release</th>
                     <th className="px-5 py-3">Status</th>
                  </tr>
               </thead>
               <tbody>
                  {activeAssignments.map((a) => (
                     <tr key={a.assignmentId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50" data-testid="current-assignment">
                        <td className="px-5 py-3 font-medium text-[#16213e]">{a.projectName} <span className="font-mono text-xs text-slate-400">{a.projectCode}</span></td>
                        <td className="px-5 py-3 text-slate-600">{a.developmentManagerName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-600">{a.teamLeadName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{a.projectRole ?? "—"}</td>
                        <td className="px-5 py-3 text-center font-medium">{a.allocationPercentage}%</td>
                        <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                        <td className="px-5 py-3 text-slate-500">{a.plannedReleaseDate ? a.plannedReleaseDate.toLocaleDateString() : "—"}</td>
                        <td className="px-5 py-3 text-slate-500">—</td>
                        <td className="px-5 py-3">
                           <Badge variant={a.status === "ACTIVE" ? "success" : "warning"}>{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge>
                        </td>
                     </tr>
                  ))}
                  {activeAssignments.length === 0 && (
                     <tr><td colSpan={9} className="px-5 py-8 text-center text-sm text-slate-400">No current assignments. This resource is on the bench.</td></tr>
                  )}
               </tbody>
            </table>
         </Card>

         {/* Future Assignments */}
         {futureAssignments.length > 0 && (
            <Card className="mt-6 overflow-x-auto p-0">
               <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Future Assignments</h2>
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Project</th>
                        <th className="px-5 py-3">Development Manager</th>
                        <th className="px-5 py-3">Team Lead</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3 text-center">Allocation</th>
                        <th className="px-5 py-3">Starts</th>
                        <th className="px-5 py-3">Planned release</th>
                        <th className="px-5 py-3">Status</th>
                     </tr>
                  </thead>
                  <tbody>
                     {futureAssignments.map((a) => (
                        <tr key={a.assignmentId} className="border-b border-slate-50 last:border-0" data-testid="future-assignment">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{a.projectName}</td>
                           <td className="px-5 py-3 text-slate-600">{a.developmentManagerName ?? "—"}</td>
                           <td className="px-5 py-3 text-slate-600">{a.teamLeadName ?? "—"}</td>
                           <td className="px-5 py-3 text-slate-500">{a.projectRole ?? "—"}</td>
                           <td className="px-5 py-3 text-center font-medium">{a.allocationPercentage}%</td>
                           <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                           <td className="px-5 py-3 text-slate-500">{a.plannedReleaseDate ? a.plannedReleaseDate.toLocaleDateString() : "—"}</td>
                           <td className="px-5 py-3"><Badge variant="neutral">{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge></td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </Card>
         )}

         {/* Future Availability */}
         {resourceCtx.upcomingReleases.length > 0 && (
            <Card className="mt-6">
               <h2 className="text-sm font-semibold text-[#16213e]">Upcoming Releases</h2>
               <div className="mt-3 space-y-2">
                  {resourceCtx.upcomingReleases.map((r) => (
                     <div key={r.assignmentId} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-2.5">
                        <div>
                           <p className="text-sm font-medium text-[#16213e]">{r.projectName}</p>
                           <p className="text-xs text-slate-400">{r.allocationPercentage}% releasing</p>
                        </div>
                        <span className="text-sm text-slate-500">{r.releaseDate.toLocaleDateString()}</span>
                     </div>
                  ))}
               </div>
            </Card>
         )}

         {/* Skills */}
         <Card className="mt-6 overflow-x-auto p-0">
            <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Skills</h2>
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Skill</th>
                     <th className="px-5 py-3">Category</th>
                     <th className="px-5 py-3 text-center">Proficiency</th>
                     <th className="px-5 py-3 text-center">Experience</th>
                     <th className="px-5 py-3 text-center">Primary</th>
                  </tr>
               </thead>
               <tbody>
                  {skills.map((us) => (
                     <tr key={us.skillId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-[#16213e]">{us.skillName}</td>
                        <td className="px-5 py-3 text-slate-500">{us.category}</td>
                        <td className="px-5 py-3 text-center">
                           <Badge variant={us.proficiencyLevel === "EXPERT" || us.proficiencyLevel === "ADVANCED" ? "success" : us.proficiencyLevel === "INTERMEDIATE" ? "warning" : "neutral"}>
                              {us.proficiencyLevel}
                           </Badge>
                        </td>
                        <td className="px-5 py-3 text-center text-slate-500">{us.yearsExperience}y</td>
                        <td className="px-5 py-3 text-center">{us.isPrimary ? "★" : ""}</td>
                     </tr>
                  ))}
                  {skills.length === 0 && (
                     <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">No skills recorded yet. Skills make it possible to match this person to requests.</td></tr>
                  )}
               </tbody>
            </table>
         </Card>

         {/* Assignment History */}
         {releasedAssignments.length > 0 && (
            <Card className="mt-6 overflow-x-auto p-0">
               <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Assignment History</h2>
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Project</th>
                        <th className="px-5 py-3">Development Manager</th>
                        <th className="px-5 py-3">Team Lead</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3 text-center">Allocation</th>
                        <th className="px-5 py-3">Start</th>
                        <th className="px-5 py-3">Planned release</th>
                        <th className="px-5 py-3">Actual release</th>
                        <th className="px-5 py-3">Status</th>
                     </tr>
                  </thead>
                  <tbody>
                     {releasedAssignments.map((h) => (
                        <tr key={h.assignmentId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50" data-testid="history-assignment">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{h.projectName}</td>
                           <td className="px-5 py-3 text-slate-600">{h.developmentManagerName ?? "—"}</td>
                           <td className="px-5 py-3 text-slate-600">{h.teamLeadName ?? "—"}</td>
                           <td className="px-5 py-3 text-slate-500">{h.projectRole ?? "—"}</td>
                           <td className="px-5 py-3 text-center">{h.allocationPercentage}%</td>
                           <td className="px-5 py-3 text-slate-500">{h.startDate.toLocaleDateString()}</td>
                           <td className="px-5 py-3 text-slate-500">{h.plannedReleaseDate ? h.plannedReleaseDate.toLocaleDateString() : "—"}</td>
                           <td className="px-5 py-3 text-slate-500">{h.endDate ? h.endDate.toLocaleDateString() : "—"}</td>
                           <td className="px-5 py-3"><Badge variant="neutral">{ASSIGNMENT_STATUS_LABEL[h.status] ?? h.status}</Badge></td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </Card>
         )}
      </div>
   );
}
