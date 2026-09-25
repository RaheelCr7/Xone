import { requireUser, hasCapability } from "@/lib/auth";
import { calculateDemandAging } from "@/lib/resourceForecast";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";

export default async function DemandAnalyticsPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewDemandAnalytics") || hasCapability(user, "canViewUtilization");
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const today = new Date();
   today.setHours(0, 0, 0, 0);

   // Fetch demand aging data
   const openRequests = await (await import("@/lib/prisma")).prisma.resourceRequest.findMany({
      where: { status: { notIn: ["FULFILLED", "REJECTED", "CANCELLED"] } },
      select: {
         id: true,
         numberOfResources: true,
         priority: true,
         createdAt: true,
         status: true,
         project: { select: { name: true } },
         requiredStaffRole: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
   });

   const agingEntries = calculateDemandAging(
      openRequests.map((r) => ({
         id: r.id,
         projectName: r.project.name,
         roleName: r.requiredStaffRole?.name ?? null,
         createdDate: r.createdAt,
         priority: r.priority,
         numberOfResources: r.numberOfResources,
         status: r.status,
      })),
      today,
   );

   // Aggregate aging buckets
   const agingBuckets = { "0-7": 0, "8-14": 0, "15-30": 0, "30+": 0 };
   for (const entry of agingEntries) {
      agingBuckets[entry.bucket]++;
   }

   // Critical requests open >14 days
   const staleCritical = agingEntries.filter((e) => e.priority === "CRITICAL" && (e.bucket === "15-30" || e.bucket === "30+"));

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Demand Analytics</h1>
         <p className="mt-1 text-sm text-slate-500">
            Demand aging, fulfillment lead times, and utilization metrics.
         </p>

         {/* Demand Aging Summary */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard tint="green" label="0-7 days" value={agingBuckets["0-7"]} />
            <StatCard tint="amber" label="8-14 days" value={agingBuckets["8-14"]} />
            <StatCard tint="red" label="15-30 days" value={agingBuckets["15-30"]} />
            <StatCard tint="red" label="30+ days" value={agingBuckets["30+"]} />
         </div>

         {/* Stale Critical */}
         {staleCritical.length > 0 && (
            <Card className="mt-4 border-l-4 border-l-rose-500">
               <p className="text-sm font-semibold text-rose-700">Stale Critical Requests</p>
               <p className="mt-1 text-xs text-slate-500">
                  {staleCritical.length} critical request{staleCritical.length > 1 ? "s" : ""} open for more than 14 days.
               </p>
            </Card>
         )}

         {/* Demand Aging Table */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Open Request Aging</h2>
            <Card className="mt-3 overflow-x-auto p-0">
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Project</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3 text-center">Resources</th>
                        <th className="px-5 py-3">Age</th>
                        <th className="px-5 py-3">Bucket</th>
                        <th className="px-5 py-3">Priority</th>
                     </tr>
                  </thead>
                  <tbody>
                     {agingEntries.map((entry) => (
                        <tr key={entry.requestId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{entry.projectName}</td>
                           <td className="px-5 py-3 text-slate-500">{entry.roleName ?? "—"}</td>
                           <td className="px-5 py-3 text-center">{entry.numberOfResources}</td>
                           <td className="px-5 py-3 text-slate-500">{entry.ageDays}d</td>
                           <td className="px-5 py-3">
                              <Badge variant={entry.bucket === "30+" ? "danger" : entry.bucket === "15-30" ? "warning" : "neutral"}>
                                 {entry.bucket} days
                              </Badge>
                           </td>
                           <td className="px-5 py-3">
                              <Badge variant={entry.priority === "CRITICAL" ? "danger" : entry.priority === "HIGH" ? "warning" : "neutral"}>
                                 {entry.priority}
                              </Badge>
                           </td>
                        </tr>
                     ))}
                     {agingEntries.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">No open requests.</td></tr>
                     )}
                  </tbody>
               </table>
            </Card>
         </div>
      </div>
   );
}
