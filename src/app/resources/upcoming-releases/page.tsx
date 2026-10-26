import { requireUser, hasCapability } from "@/lib/auth";
import { getUpcomingReleases } from "@/lib/resourceReleases";
import { getAllUsersAllocationSummaries } from "@/lib/resourceAllocation";
import { getResourceScope } from "@/lib/authorization";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import NoAccess from "@/components/NoAccess";

export default async function UpcomingReleasesPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewResources") || hasCapability(user, "canViewBench");
   if (!canView) return <NoAccess />;

   const ranges = [7, 30, 60, 90];
   // One query for the longest window; the shorter windows are subsets of it.
   const [scopeIds, releases, allocSummaries] = await Promise.all([getResourceScope(user), getUpcomingReleases(ranges[ranges.length - 1]), getAllUsersAllocationSummaries()]);
   const scope = new Set(scopeIds);
   const visible = releases.filter((release) => scope.has(release.userId));
   const cutoffFor = (days: number) => { const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + days); return cutoff; };
   const allReleases = ranges.map((days) => { const cutoff = cutoffFor(days); return visible.filter((release) => release.plannedReleaseDate !== null && release.plannedReleaseDate <= cutoff); });

   function getAvailabilityAfter(release: (typeof allReleases)[0][number]) {
      const userTotal = allocSummaries.get(release.userId)?.totalAllocation ?? 0;
      // A move / Team Lead change continues the allocation from the release date.
      const remaining = userTotal - release.allocationPercentage + release.successorAssignments.reduce((sum, s) => sum + s.allocationPercentage, 0);
      if (remaining <= 0) return "0%";
      return `${remaining}%`;
   }

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-ink">Upcoming Releases</h1>
         <p className="mt-1 text-sm text-slate-500">
            Scheduled resource releases in the coming days.
         </p>

         {ranges.map((days, idx) => {
            const releases = allReleases[idx];
            return (
               <div key={days} className="mt-6">
                  <h2 className="text-lg font-semibold text-ink">Next {days} days</h2>
                  <Card className="mt-3 overflow-x-auto p-0">
                     <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                           <tr>
                              <th className="px-5 py-3">Resource</th>
                              <th className="px-5 py-3">Project</th>
                              <th className="px-5 py-3">Team Lead</th>
                              <th className="px-5 py-3 text-center">Allocation</th>
                              <th className="px-5 py-3">Release Date</th>
                              <th className="px-5 py-3 text-center">Availability After</th>
                           </tr>
                        </thead>
                        <tbody>
                           {releases.map((r) => (
                              <tr key={r.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                                 <td className="px-5 py-3">
                                    <div className="flex items-center gap-2">
                                       <Avatar name={r.user.fullName} size={24} />
                                       <span className="font-medium text-ink">{r.user.fullName}</span>
                                    </div>
                                 </td>
                                 <td className="px-5 py-3 font-medium text-ink">
                                    {r.project.name}
                                    {r.successorAssignments[0] && (
                                       <div className="mt-1">
                                          <Badge variant="neutral">
                                             {r.successorAssignments[0].project.id === r.project.id ? "Team Lead change" : `Moving to ${r.successorAssignments[0].project.name}`}
                                          </Badge>
                                       </div>
                                    )}
                                 </td>
                                 <td className="px-5 py-3 text-slate-500">{r.teamLead?.fullName ?? r.projectTeam?.name ?? "—"}</td>
                                 <td className="px-5 py-3 text-center font-medium">{r.allocationPercentage}%</td>
                                 <td className="px-5 py-3 text-slate-500">{r.plannedReleaseDate!.toLocaleDateString()}</td>
                                 <td className="px-5 py-3 text-center font-medium text-ink">
                                    {getAvailabilityAfter(r)}
                                 </td>
                              </tr>
                           ))}
                           {releases.length === 0 && (
                              <tr><td colSpan={6} className="px-5 py-4 text-center text-sm text-slate-400">No releases in this period.</td></tr>
                           )}
                        </tbody>
                     </table>
                  </Card>
               </div>
            );
         })}
      </div>
   );
}
