import { requireUser, hasCapability } from "@/lib/auth";
import { getRequestsForTeamLead } from "@/lib/resourceRequests";
import { REQUEST_STATUS_LABEL, REQUEST_PRIORITY_LABEL } from "@/lib/resourceRequests";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Link from "next/link";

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

export default async function MyRequestsPage({
   searchParams,
}: {
   searchParams: Promise<{ cancelled?: string; created?: string }>;
}) {
   const user = await requireUser();
   const canCreate = hasCapability(user, "canCreateRequest");

   const { cancelled, created } = await searchParams;
   const requests = await getRequestsForTeamLead(user.id);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">My Resource Requests</h1>
               <p className="mt-1 text-sm text-slate-500">
                  Track resource requests you have submitted for your teams.
               </p>
            </div>
            {canCreate && (
               <Link
                  href="/resources/requests/new"
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
               >
                  New request
               </Link>
            )}
         </div>

         {created && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Request submitted.</div>}
         {cancelled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Request cancelled.</div>}

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Project</th>
                     <th className="px-5 py-3">Team</th>
                     <th className="px-5 py-3">Role</th>
                     <th className="px-5 py-3 text-center">Required</th>
                     <th className="px-5 py-3 text-center">Filled</th>
                     <th className="px-5 py-3">From</th>
                     <th className="px-5 py-3">Until</th>
                     <th className="px-5 py-3">Priority</th>
                     <th className="px-5 py-3">Status</th>
                     <th className="px-5 py-3"></th>
                  </tr>
               </thead>
               <tbody>
                  {requests.map((req) => (
                     <tr key={req.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-[#16213e]">{req.project.name}</td>
                        <td className="px-5 py-3 text-slate-500">{req.projectTeam?.name ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{req.requiredStaffRole?.name ?? "—"}</td>
                        <td className="px-5 py-3 text-center font-medium">{req.numberOfResources}</td>
                        <td className="px-5 py-3 text-center font-medium">{(req as unknown as { _count: { assignments: number } })._count?.assignments ?? 0}</td>
                        <td className="px-5 py-3 text-slate-500">{req.requiredFromDate.toLocaleDateString()}</td>
                        <td className="px-5 py-3 text-slate-500">{req.requiredUntilDate.toLocaleDateString()}</td>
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
                           <Link href={`/resources/requests/${req.id}`} className="text-xs font-medium text-sky-600 hover:text-sky-800">
                              View
                           </Link>
                        </td>
                     </tr>
                  ))}
                  {requests.length === 0 && (
                     <tr>
                        <td colSpan={10} className="px-5 py-8 text-center text-sm text-slate-400">
                           No resource requests yet. Raise one when a project needs another person; the resource team will pick it up.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
