/* eslint-disable @typescript-eslint/no-explicit-any */
import { LeaveOverlayBadge } from "@/app/leave/LeaveBits";
import { requireUser, hasCapability } from "@/lib/auth";
import { getTeamLead360 } from "@/lib/insights/teamLead360";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Link from "next/link";
import { findCurrentReviewPeriod } from "@/lib/scoring";
import { getScoringWork } from "@/lib/performance/scoringQueue";
import NoAccess from "@/components/NoAccess";

export default async function TeamLead360Page() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewResources") || hasCapability(user, "canCreateRequest");
   if (!canView) return <NoAccess />;

   const { summary, attentionItems, availability } = await getTeamLead360(user as any);
   // Scoring due follows F2 scoring ownership (not team membership); unavailable is shown as such, never as zero.
   let scoringDue: number | null = null;
   let scoringPeriod: string | null = null;
   if (hasCapability(user, "canViewPerformanceDetail")) {
      try {
         const period = await findCurrentReviewPeriod(new Date());
         if (period) {
            scoringPeriod = period.label;
            scoringDue = (await getScoringWork(user.id, period)).rows.filter((row) => row.score === null || row.score.status === "REJECTED").length;
         }
      } catch { scoringDue = null; }
   }

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">My Team</h1>
         <p className="mt-1 text-sm text-slate-500">Team Lead operational workspace.</p>
         {Object.entries(availability).filter(([, result]) => result.status === "UNAVAILABLE").map(([module, result]) => (
            <p key={module} role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{module}: {result.status === "UNAVAILABLE" ? result.reason : ""}</p>
         ))}

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
            <StatCard dark label="Team Size" value={summary.teamSize} />
            <StatCard tint="green" label="Fully Allocated" value={summary.fullyAllocated} />
            <StatCard tint="amber" label="Partial" value={summary.partiallyAvailable} />
            <StatCard tint="purple" label="Bench" value={summary.bench} />
            <StatCard tint="red" label="Overallocated" value={summary.overallocated} />
         </div>

         <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-5">
            <Card>
               <p className="text-sm font-medium text-slate-500">Reviews to score{scoringPeriod ? ` (${scoringPeriod})` : ""}</p>
               <p className="mt-1 text-xl font-bold text-[#16213e]" data-testid="tl360-scoring-due">{scoringDue === null ? "—" : <Link href="/team" className="text-sky-700">{scoringDue}</Link>}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Upcoming Releases</p>
               <p className="mt-1 text-xl font-bold text-sky-600">{summary.upcomingReleases}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Open Requests</p>
               <p className="mt-1 text-xl font-bold text-amber-600">{summary.openRequests}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Critical Requests</p>
               <p className="mt-1 text-xl font-bold text-rose-600">{summary.criticalRequests}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Team KPI Avg</p>
               <p className="mt-1 text-xl font-bold text-[#16213e]">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : summary.teamKpiAverage === null ? "—" : `${summary.teamKpiAverage}%`}</p>
            </Card>
         </div>

         {attentionItems.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Attention Required</h2>
               <div className="mt-3 space-y-2">
                  {attentionItems.map((item, i) => (
                     <div key={i} className={`rounded-xl px-4 py-3 ${
                        item.severity === "CRITICAL" ? "bg-rose-50 border-l-4 border-l-rose-500" :
                        item.severity === "WARNING" ? "bg-amber-50 border-l-4 border-l-amber-500" :
                        "bg-sky-50 border-l-4 border-l-sky-500"
                     }`}>
                        <div className="flex items-center justify-between">
                           <p className="text-sm font-medium text-slate-700">{item.message}</p>
                           <Badge variant={
                              item.severity === "CRITICAL" ? "danger" :
                              item.severity === "WARNING" ? "warning" : "neutral"
                           }>{item.severity}</Badge>
                        </div>
                     </div>
                  ))}
               </div>
            </div>
         )}

         <div className="mt-6 space-y-3 md:hidden" data-testid="tl360-cards">
            {summary.members.map((member) => (
               <Card key={member.userId} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                     <Link href={`/resources/${member.userId}`} className="font-medium text-sky-600">{member.fullName}</Link>
                     <LeaveOverlayBadge overlay={member.leave} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{member.currentProjects.map((project) => `${project.name} (${project.allocation}%)`).join(", ") || "No current project"}</p>
                  <p className="mt-1 text-sm text-slate-600">{member.totalAllocation}% allocated &middot; {member.availableCapacity}% available{member.upcomingRelease ? ` · release ${member.upcomingRelease.date.toLocaleDateString()}` : ""}</p>
                  {member.attentionFlags.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{member.attentionFlags.map((flag) => <Badge key={flag} variant="warning" className="!text-[10px]">{flag}</Badge>)}</div>}
               </Card>
            ))}
            {summary.members.length === 0 && <Card><p className="text-sm text-slate-500">No team members yet. People appear here when they are assigned to a team you lead.</p></Card>}
         </div>

         <Card className="mt-6 hidden overflow-x-auto p-0 md:block">
            <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Team Members</h2>
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Projects</th>
                     <th className="px-5 py-3 text-center">Allocation</th>
                     <th className="px-5 py-3 text-center">Available</th>
                     <th className="px-5 py-3">Upcoming Release</th>
                     <th className="px-5 py-3 text-center">KPI</th>
                     <th className="px-5 py-3">Leave</th>
                     <th className="px-5 py-3">Status</th>
                  </tr>
               </thead>
               <tbody>
                  {summary.members.map((member) => (
                     <tr key={member.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3">
                           <Link href={`/resources/${member.userId}`} className="font-medium text-sky-600 hover:text-sky-800">
                              {member.fullName}
                           </Link>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500">
                           {member.currentProjects.map((p) => `${p.name} (${p.allocation}%)`).join(", ") || "—"}
                        </td>
                        <td className="px-5 py-3 text-center font-medium">{member.totalAllocation}%</td>
                        <td className="px-5 py-3 text-center">{member.availableCapacity}%</td>
                        <td className="px-5 py-3 text-slate-500">
                           {member.upcomingRelease ? `${member.upcomingRelease.projectName} (${member.upcomingRelease.date.toLocaleDateString()})` : "—"}
                        </td>
                        <td className="px-5 py-3 text-center">{availability.performance.status === "UNAVAILABLE" ? "Unavailable" : member.kpiScore ?? "—"}</td>
                        <td className="px-5 py-3" data-testid={`tl360-leave-${member.userId}`}><LeaveOverlayBadge overlay={member.leave} /></td>
                        <td className="px-5 py-3">
                           {member.attentionFlags.length > 0 ? (
                              <div className="flex gap-1">
                                 {member.attentionFlags.map((flag) => (
                                    <Badge key={flag} variant={flag.includes("Overallocated") ? "danger" : flag.includes("Review") ? "danger" : "warning"} className="!text-[10px]">
                                       {flag}
                                    </Badge>
                                 ))}
                              </div>
                           ) : (
                              <Badge variant="success">{availability.performance.status === "UNAVAILABLE" ? "Resource OK" : "OK"}</Badge>
                           )}
                        </td>
                     </tr>
                  ))}
                  {summary.members.length === 0 && (
                     <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">No team members found.</td></tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
