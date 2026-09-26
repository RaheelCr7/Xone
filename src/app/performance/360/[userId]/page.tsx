import { requireUser } from "@/lib/auth";
import { getAuthorizedPerformanceSummary, getAuthorizedPerformanceHistory } from "@/lib/performance/public";
import { getAuthorizedResourceContext } from "@/lib/resource/public";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import Link from "next/link";
import { available } from "@/lib/insights/availability";
import NoAccess from "@/components/NoAccess";

const TREND_LABEL: Record<string, string> = {
   improving: "↑ Improving",
   declining: "↓ Declining",
   stable: "→ Stable",
   no_data: "No data",
};

export default async function Performance360Page({
   params,
}: {
   params: Promise<{ userId: string }>;
}) {
   const currentUser = await requireUser();
   const { userId } = await params;
   const uid = Number(userId);

   // Load data concurrently
   const [performanceResult, historyResult, resourceResult, skillResult] = await Promise.all([
      available(() => getAuthorizedPerformanceSummary(currentUser, uid), "Performance data could not be loaded."),
      available(() => getAuthorizedPerformanceHistory(currentUser, uid), "Performance history could not be loaded."),
      available(() => getAuthorizedResourceContext(currentUser, uid), "Resource data could not be loaded."),
      available(() => getAuthorizedUserSkills(currentUser, uid), "Skills could not be loaded."),
   ]);
   if (performanceResult.status === "UNAVAILABLE") return <div role="status" className="p-8 text-amber-800">{performanceResult.reason}</div>;
   if (!performanceResult.data) return <NoAccess title="You can't view this person's performance" message="Performance details are private to the person, their scoring owner and people with the right permission." />;
   const perfSummary = performanceResult.data;
   const perfHistory = historyResult.status === "AVAILABLE" ? historyResult.data : [];
   const resourceCtx = resourceResult.status === "AVAILABLE" ? resourceResult.data : null;
   const skills = skillResult.status === "AVAILABLE" ? skillResult.data : [];

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         {[historyResult, resourceResult, skillResult].filter((result) => result.status === "UNAVAILABLE").map((result) => result.status === "UNAVAILABLE" && <p key={result.reason} role="status" className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{result.reason}</p>)}
         {/* Identity Header */}
         <div className="flex items-center gap-4">
            <Avatar name={perfSummary?.fullName ?? "Unknown"} size={56} />
            <div className="flex-1">
               <h1 className="text-3xl font-bold text-[#16213e]">{perfSummary?.fullName ?? "Unknown"}</h1>
               <p className="mt-1 text-sm text-slate-500">Performance 360</p>
            </div>
            {perfSummary && (
               <div className="text-right">
                  <p className="text-xs text-slate-400">Current Score</p>
                  <p className="text-2xl font-bold text-[#16213e]">{perfSummary.currentScore ?? "—"}%</p>
               </div>
            )}
         </div>

         {/* Performance Summary */}
         {perfSummary && (
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
               <StatCard dark label="Current Score" value={`${perfSummary.currentScore ?? "—"}%`} />
               <StatCard tint="green" label="Previous Score" value={`${perfSummary.previousScore ?? "—"}%`} />
               <StatCard
                  tint={perfSummary.warningStatus === "ON_TRACK" ? "green" : perfSummary.warningStatus === "REVIEW_TRIGGERED" ? "red" : "amber"}
                  label="Status"
                  value={perfSummary.warningStatus === "ON_TRACK" ? "On Track" : perfSummary.warningStatus === "NO_DATA" ? "No Data" : perfSummary.warningStatus === "CAUTION" ? "Caution" : "Review Triggered"}
               />
               <StatCard tint="blue" label="Trend" value={TREND_LABEL[perfSummary.trend] ?? "—"} />
            </div>
         )}

         {/* Performance Trend */}
         {perfSummary && perfSummary.weeklyTrend.length > 0 && (
            <Card className="mt-6">
               <h2 className="text-sm font-semibold text-[#16213e]">Performance Trend (Last 12 Periods)</h2>
               <div className="mt-3 flex items-end gap-1">
                  {perfSummary.weeklyTrend.slice(-12).map((point, i) => (
                     <div key={i} className="flex flex-1 flex-col items-center gap-1">
                        <div className="w-full rounded-t bg-gradient-to-t from-sky-500 to-teal-400" style={{ height: `${Math.max(4, point.percent)}px` }} />
                        <span className="text-[10px] text-slate-400">{point.isoWeek}</span>
                     </div>
                  ))}
               </div>
            </Card>
         )}

         {/* Review History */}
         {perfHistory.length > 0 && (
            <Card className="mt-6 overflow-x-auto p-0">
               <h2 className="px-5 pt-4 text-sm font-semibold text-[#16213e]">Review History</h2>
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Period</th>
                        <th className="px-5 py-3 text-center">Score</th>
                        <th className="px-5 py-3">Status</th>
                     </tr>
                  </thead>
                  <tbody>
                     {perfHistory.slice(-10).reverse().map((entry, i) => (
                        <tr key={i} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{entry.isoWeek}</td>
                           <td className="px-5 py-3 text-center">{Math.round(entry.averagePercent)}%</td>
                           <td className="px-5 py-3"><Badge variant={entry.status === "APPROVED" ? "success" : entry.status === "PENDING" ? "warning" : "danger"}>{entry.status}</Badge></td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </Card>
         )}

         {/* Resource Context (optional) */}
         {resourceCtx && (
            <Card className="mt-6">
               <h2 className="text-sm font-semibold text-[#16213e]">Resource Context</h2>
               <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                     <p className="text-xs text-slate-400">Total Allocation</p>
                     <p className="text-sm font-semibold text-[#16213e]">{resourceCtx.totalAllocation}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Available</p>
                     <p className="text-sm font-semibold text-[#16213e]">{resourceCtx.availableCapacity}%</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Projects</p>
                     <p className="text-sm font-semibold text-[#16213e]">{resourceCtx.currentAssignments.length}</p>
                  </div>
                  <div>
                     <p className="text-xs text-slate-400">Upcoming Release</p>
                     <p className="text-sm font-semibold text-[#16213e]">{resourceCtx.upcomingReleases.length > 0 ? resourceCtx.upcomingReleases[0].releaseDate.toLocaleDateString() : "—"}</p>
                  </div>
               </div>
            </Card>
         )}

         {/* Skills */}
         {skills.length > 0 && (
            <Card className="mt-6">
               <h2 className="text-sm font-semibold text-[#16213e]">Skills</h2>
               <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((s) => (
                     <Badge key={s.skillId} variant={s.isPrimary ? "success" : "neutral"}>
                        {s.skillName} ({s.proficiencyLevel}{s.isPrimary ? ", primary" : ""})
                     </Badge>
                  ))}
               </div>
            </Card>
         )}

         {/* Cross-Navigation */}
         <div className="mt-6 flex gap-3">
            <Link href={`/resources/${uid}`} className="text-sm font-medium text-sky-600 hover:text-sky-800">View Resource 360 →</Link>
         </div>
      </div>
   );
}
