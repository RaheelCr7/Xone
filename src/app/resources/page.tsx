import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getResourceDashboardStats } from "@/lib/resourceBoard";
import { UTILIZATION_LABEL } from "@/lib/resourceAllocationMath";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import { LeaveOverlayBadge } from "@/app/leave/LeaveBits";

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   BENCH: "neutral",
   PARTIALLY_AVAILABLE: "warning",
   FULLY_ALLOCATED: "success",
   OVERALLOCATED: "danger",
};

export default async function AllocationBoardPage() {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewResources") || hasCapability(user, "canViewBench");
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const [{ rows, projects }, stats] = await Promise.all([
      getAllocationBoard(user),
      getResourceDashboardStats(user),
   ]);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Resource Allocation</h1>
         <p className="mt-1 text-sm text-slate-500">
            Current allocation across all active projects.
         </p>

         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <StatCard dark label="Total Resources" value={stats.totalResources} />
            <StatCard tint="green" label="Fully Allocated" value={stats.fullyAllocated} />
            <StatCard tint="amber" label="Partially Available" value={stats.partiallyAvailable} />
            <StatCard tint="purple" label="Bench" value={stats.bench} />
            <StatCard tint="red" label="Overallocated" value={stats.overallocated} />
            <StatCard tint="blue" label="Upcoming (30d)" value={stats.upcomingReleases} />
         </div>

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Role</th>
                     {projects.map((p) => (
                        <th key={p.id} className="px-5 py-3 text-center">{p.name}</th>
                     ))}
                     <th className="px-5 py-3 text-center">Total</th>
                     <th className="px-5 py-3 text-center">Available</th>
                     <th className="px-5 py-3">Status</th>
                     <th className="px-5 py-3">Leave</th>
                  </tr>
               </thead>
               <tbody>
                  {rows.map((row) => (
                     <tr key={row.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3">
                           <div className="flex items-center gap-2">
                              <Avatar name={row.fullName} size={24} />
                              <Link href={`/resources/${row.userId}`} className="font-medium text-sky-600 hover:text-sky-800">
                                 {row.fullName}
                              </Link>
                              {row.isShared && <Badge variant="warning">Shared</Badge>}
                           </div>
                        </td>
                        <td className="px-5 py-3 text-slate-500">{row.roleName ?? "—"}</td>
                        {projects.map((p) => (
                           <td key={p.id} className="px-5 py-3 text-center text-slate-500">
                              {row.projectAllocations.get(p.id) ? `${row.projectAllocations.get(p.id)}%` : "—"}
                           </td>
                        ))}
                        <td className="px-5 py-3 text-center font-medium text-[#16213e]">{row.totalAllocation}%</td>
                        <td className="px-5 py-3 text-center text-slate-500">{row.availableCapacity}%</td>
                        <td className="px-5 py-3">
                           <Badge variant={STATUS_VARIANT[row.status]}>
                              {UTILIZATION_LABEL[row.status]}
                           </Badge>
                        </td>
                        <td className="px-5 py-3" data-testid={`board-leave-${row.userId}`}><LeaveOverlayBadge overlay={row.leave} /></td>
                     </tr>
                  ))}
                  {rows.length === 0 && (
                     <tr>
                        <td colSpan={7 + projects.length} className="px-5 py-8 text-center text-sm text-slate-400">
                           No active resources.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
