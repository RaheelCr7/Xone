import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getAllRequests, REQUEST_STATUS_LABEL, REQUEST_PRIORITY_LABEL, getDemandStats } from "@/lib/resourceRequests";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import NoAccess from "@/components/NoAccess";

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   REQUESTED: "neutral",
   UNDER_REVIEW: "warning",
   PARTIALLY_FULFILLED: "warning",
   FULFILLED: "success",
   REJECTED: "danger",
   CANCELLED: "danger",
};

const PRIORITY_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   LOW: "neutral",
   MEDIUM: "neutral",
   HIGH: "warning",
   CRITICAL: "danger",
};

export default async function ResourceDemandPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewAllRequests") || hasCapability(user, "canManageRequests");
   if (!canView) return <NoAccess />;

   const [requests, stats] = await Promise.all([getAllRequests(), getDemandStats()]);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Resource Demand</h1>
         <p className="mt-1 text-sm text-slate-500">
            Organization-wide resource requests and fulfillment status.
         </p>

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <StatCard dark label="Open Requests" value={stats.openRequests} />
            <StatCard tint="red" label="Critical" value={stats.criticalRequests} />
            <StatCard tint="blue" label="Requested" value={stats.totalResourcesRequested} />
            <StatCard tint="green" label="Fulfilled" value={stats.resourcesFulfilled} />
            <StatCard tint="amber" label="Unmet Demand" value={stats.unmetDemand} />
            <StatCard tint="purple" label="Due Soon" value={stats.requestsDueSoon} />
         </div>

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Project</th>
                     <th className="px-5 py-3">Team</th>
                     <th className="px-5 py-3">TL</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3 text-center">Req</th>
                     <th className="px-5 py-3 text-center">Filled</th>
                     <th className="px-5 py-3 text-center">Remaining</th>
                     <th className="px-5 py-3 text-center">Alloc %</th>
                     <th className="px-5 py-3">Needed From</th>
                     <th className="px-5 py-3">Priority</th>
                     <th className="px-5 py-3">Status</th>
                     <th className="px-5 py-3"></th>
                  </tr>
               </thead>
               <tbody>
                  {requests.map((req) => {
                      const filled = (req as unknown as { _count: { assignments: number } })._count?.assignments ?? 0;
                     const remaining = req.numberOfResources - filled;
                     return (
                        <tr key={req.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{req.project.name}</td>
                           <td className="px-5 py-3 text-slate-500">{req.projectTeam?.name ?? "—"}</td>
                           <td className="px-5 py-3 text-slate-500">{req.requestedBy.fullName}</td>
                           <td className="px-5 py-3 text-slate-500">{req.requiredStaffRole?.name ?? "—"}</td>
                           <td className="px-5 py-3 text-center font-medium">{req.numberOfResources}</td>
                           <td className="px-5 py-3 text-center">{filled}</td>
                           <td className="px-5 py-3 text-center font-medium">{remaining > 0 ? remaining : 0}</td>
                           <td className="px-5 py-3 text-center text-slate-500">{req.allocationPercentage}%</td>
                           <td className="px-5 py-3 text-slate-500">{req.requiredFromDate.toLocaleDateString()}</td>
                           <td className="px-5 py-3">
                              <Badge variant={PRIORITY_VARIANT[req.priority] ?? "neutral"}>
                                 {REQUEST_PRIORITY_LABEL[req.priority]}
                              </Badge>
                           </td>
                           <td className="px-5 py-3">
                              <Badge variant={STATUS_VARIANT[req.status] ?? "neutral"}>
                                 {REQUEST_STATUS_LABEL[req.status]}
                              </Badge>
                           </td>
                           <td className="px-5 py-3">
                              <Link href={`/admin/resource-demand/${req.id}`} className="text-xs font-medium text-sky-600 hover:text-sky-800">
                                 Review
                              </Link>
                           </td>
                        </tr>
                     );
                  })}
                  {requests.length === 0 && (
                     <tr>
                        <td colSpan={12} className="px-5 py-8 text-center text-sm text-slate-400">
                           No resource requests yet. New requests from Team Leads will appear here for review.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
