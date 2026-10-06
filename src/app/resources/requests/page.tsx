import { requireUser, hasCapability } from "@/lib/auth";
import { getRequestsForTeamLead } from "@/lib/resourceRequests";
import { REQUEST_STATUS_LABEL, REQUEST_PRIORITY_LABEL } from "@/lib/resourceRequests";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Link from "next/link";
import PageHeader from "@/components/screen/PageHeader";
import ResourceWorkspace from "@/components/screen/ResourceWorkspace";
import { chipClass } from "@/components/screen/chips";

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
   searchParams: Promise<{ cancelled?: string; created?: string; unit?: string; status?: string }>;
}) {
   const user = await requireUser();
   const canCreate = hasCapability(user, "canCreateRequest");

   const { cancelled, created, unit, status } = await searchParams;
   const allRequests = await getRequestsForTeamLead(user.id);
   const unitFilter = unit && Number.isInteger(Number(unit)) ? Number(unit) : null;
   const OPEN = ["REQUESTED", "UNDER_REVIEW", "PARTIALLY_FULFILLED"];
   const statusFilter = status === "open" || status === "fulfilled" || status === "closed" ? status : null;
   const requests = allRequests.filter((req) => (unitFilter === null || req.project.unitId === unitFilter) && (statusFilter === null || (statusFilter === "open" ? OPEN.includes(req.status) : statusFilter === "fulfilled" ? req.status === "FULFILLED" : ["REJECTED", "CANCELLED"].includes(req.status))));
   const hrefWith = (next: { unit?: number | null; status?: string | null }) => {
      const params = new URLSearchParams();
      const u = next.unit === undefined ? unitFilter : next.unit;
      const st = next.status === undefined ? statusFilter : next.status;
      if (u !== null) params.set("unit", String(u));
      if (st) params.set("status", st);
      return params.size ? `/resources/requests?${params}` : "/resources/requests";
   };
   const openCount = allRequests.filter((r) => OPEN.includes(r.status)).length;
   const fulfilledCount = allRequests.filter((r) => r.status === "FULFILLED").length;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <ResourceWorkspace user={user} active="requests" />
         <PageHeader title="My Resource Requests" subtitle="Track resource requests you have submitted for your teams.">
            {canCreate && (
               <Link
                  href="/resources/requests/new"
                  className="inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-on-primary shadow-sm transition hover:bg-primary-hover"
               >
                  New request
               </Link>
            )}
         </PageHeader>

         <div className="stagger mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="request-summary">
            {[
               { label: "Requests", value: allRequests.length },
               { label: "Open", value: openCount },
               { label: "Fulfilled", value: fulfilledCount },
               { label: "People still needed", value: allRequests.filter((r) => OPEN.includes(r.status)).reduce((sum, r) => sum + Math.max(0, r.numberOfResources - ((r as unknown as { _count: { assignments: number } })._count?.assignments ?? 0)), 0) },
            ].map((item) => (
               <div key={item.label} className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className="tabular mt-1 text-3xl font-bold tracking-tight text-ink">{item.value}</p>
               </div>
            ))}
         </div>

         <div className="mt-4 space-y-2 rounded-2xl bg-surface p-3 shadow-[var(--shadow-card)]" data-testid="request-filters">
            <div className="flex flex-wrap items-center gap-1.5">
               <span className="w-14 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Status</span>
               {[{ key: null, label: "All" }, { key: "open", label: "Open" }, { key: "fulfilled", label: "Fulfilled" }, { key: "closed", label: "Rejected or cancelled" }].map((item) => (
                  <Link key={item.label} href={hrefWith({ status: item.key })} aria-current={statusFilter === item.key ? "true" : undefined} className={chipClass(statusFilter === item.key)}>{item.label}</Link>
               ))}
               <span className="ml-auto text-xs text-slate-500">{requests.length} of {allRequests.length}</span>
            </div>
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
                        <td className="px-5 py-3 font-medium text-ink">{req.project.name}</td>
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
