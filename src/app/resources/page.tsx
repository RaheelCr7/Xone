import Link from "next/link";
import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getAllocationBoard } from "@/lib/resourceBoard";
import { getResourceDashboardStats } from "@/lib/resourceBoard";
import { UTILIZATION_LABEL } from "@/lib/resourceAllocationMath";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Avatar from "@/components/ui/Avatar";
import { LeaveOverlayBadge } from "@/app/leave/LeaveBits";
import NoAccess from "@/components/NoAccess";
import { DISCIPLINES, disciplineLabel, parseDiscipline } from "@/lib/discipline";

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   BENCH: "neutral",
   PARTIALLY_AVAILABLE: "warning",
   FULLY_ALLOCATED: "success",
   OVERALLOCATED: "danger",
};

export default async function AllocationBoardPage({ searchParams }: { searchParams: Promise<{ discipline?: string }> }) {
   const user = await requireUser();
   const showLevel = canViewStaffLevel(user);
   const canView = hasCapability(user, "canViewResources") || hasCapability(user, "canViewBench");
   if (!canView) return <NoAccess />;

   const discipline = parseDiscipline((await searchParams).discipline);
   const [{ rows: allRows, projects }, stats] = await Promise.all([
      getAllocationBoard(user),
      getResourceDashboardStats(user),
   ]);

   const rows = discipline ? allRows.filter((row) => row.discipline === discipline) : allRows;
   const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium ${active ? "bg-[#16213e] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="text-3xl font-bold text-[#16213e]">Resource Allocation</h1>
            {/* A file download, not a page navigation. */}
            <a href="/resources/export" download className="rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200" data-testid="export-board">Export CSV</a>
         </div>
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

         <div className="mt-5 flex flex-wrap items-center gap-2" data-testid="discipline-filter">
            <Link href="/resources" className={chip(!discipline)}>All disciplines</Link>
            {DISCIPLINES.map((d) => (
               <Link key={d.value} href={`/resources?discipline=${d.value}`} className={chip(discipline === d.value)}>{d.label}</Link>
            ))}
            {discipline && <span className="text-xs text-slate-400">{rows.length} shown</span>}
         </div>

         <div className="mt-4 space-y-3 md:hidden" data-testid="board-cards">
            {rows.map((row) => (
               <Card key={row.userId} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                     <div className="min-w-0">
                        <Link href={`/resources/${row.userId}`} className="font-medium text-sky-600">{row.fullName}</Link>
                        <p className="text-xs text-slate-500">{(showLevel ? row.roleName : row.jobTitle) ?? "—"}{row.discipline ? ` · ${disciplineLabel(row.discipline)}` : ""}{row.isShared ? " · Shared" : ""}</p>
                     </div>
                     <Badge variant={STATUS_VARIANT[row.status]}>{UTILIZATION_LABEL[row.status]}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{row.totalAllocation}% allocated &middot; {row.availableCapacity}% available</p>
                  <div className="mt-1.5"><LeaveOverlayBadge overlay={row.leave} /></div>
               </Card>
            ))}
            {rows.length === 0 && <Card><p className="text-sm text-slate-500">No one is on the board yet.</p></Card>}
         </div>

         <Card className="mt-4 hidden overflow-x-auto p-0 md:block">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3">Discipline</th>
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
                        <td className="px-5 py-3 text-slate-500">{(showLevel ? row.roleName : row.jobTitle) ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{disciplineLabel(row.discipline) || "—"}</td>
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
                        <td colSpan={8 + projects.length} className="px-5 py-8 text-center text-sm text-slate-400">
                           No one is on the board yet. People appear here once they are assigned to a project or fall inside your view.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
