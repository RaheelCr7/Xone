import { requireUser, hasCapability, canViewStaffLevel } from "@/lib/auth";
import { getBenchUsers } from "@/lib/resourceBench";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import Card from "@/components/ui/Card";
import Avatar from "@/components/ui/Avatar";
import WarningBadge from "@/components/WarningBadge";
import NoAccess from "@/components/NoAccess";

export default async function BenchPage() {
   const user = await requireUser();
   const showLevel = canViewStaffLevel(user);
   const canView = hasCapability(user, "canViewBench") || hasCapability(user, "canViewResources");
   if (!canView) return <NoAccess />;

   const benchUsers = await getBenchUsers(user);

   const withWarnings = await Promise.all(
      benchUsers.map(async (u) => {
         const performance = await getAuthorizedPerformanceSummary(user, u.id);
         return { ...u, warningStatus: performance?.warningStatus ?? null };
      }),
   );

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Bench</h1>
         <p className="mt-1 text-sm text-slate-500">
            Resources with 0% effective allocation — available for new assignments.
         </p>

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Resource</th>
                     <th className="px-5 py-3">Staff Role</th>
                     <th className="px-5 py-3">Department</th>
                     <th className="px-5 py-3">Manager</th>
                     <th className="px-5 py-3">Last Project</th>
                     <th className="px-5 py-3">Available Since</th>
                     <th className="px-5 py-3">KPI Status</th>
                  </tr>
               </thead>
               <tbody>
                  {withWarnings.map((u) => (
                     <tr key={u.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3">
                           <div className="flex items-center gap-2">
                              <Avatar name={u.fullName} size={24} />
                              <span className="font-medium text-[#16213e]">{u.fullName}</span>
                           </div>
                        </td>
                        <td className="px-5 py-3 text-slate-500">{(showLevel ? u.roleName : u.jobTitle) ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{u.departmentName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{u.managerName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{u.lastProjectName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">
                           {u.lastProjectDate ? u.lastProjectDate.toLocaleDateString() : "—"}
                        </td>
                        <td className="px-5 py-3">
                           <WarningBadge status={u.warningStatus} />
                        </td>
                     </tr>
                  ))}
                  {withWarnings.length === 0 && (
                     <tr>
                        <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-400">
                           Everyone is allocated — no one on the bench.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
