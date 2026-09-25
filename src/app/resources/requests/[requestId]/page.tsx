import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canProposeToRequest, canViewRequestDetail } from "@/lib/requestVisibility";
import { REQUEST_PRIORITY_LABEL, REQUEST_STATUS_LABEL } from "@/lib/resourceRequests";
import { getCandidateMatchingForRequest, getCandidatesForRequest } from "@/lib/resourceCandidates";
import { proposeCandidateAction } from "../actions";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";

export default async function TeamLeadRequestDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ requestId: string }>;
   searchParams: Promise<{ created?: string; proposed?: string; error?: string }>;
}) {
   const actor = await requireUser();
   const { requestId } = await params;
   const id = Number(requestId);
   if (!Number.isSafeInteger(id) || id <= 0) notFound();
   const request = await prisma.resourceRequest.findUnique({
      where: { id },
      include: {
         project: { select: { name: true } },
         projectTeam: { select: { name: true, teamLeadUserId: true } },
         requiredStaffRole: { select: { name: true } },
         _count: { select: { assignments: true } },
      },
   });
   if (!request || !canViewRequestDetail(actor, request)) notFound();
   const { created, proposed, error } = await searchParams;
   const canPropose = canProposeToRequest(actor, request);
   const [proposals, matching] = await Promise.all([
      getCandidatesForRequest(id),
      canPropose ? getCandidateMatchingForRequest(id) : Promise.resolve(null),
   ]);
   const proposedIds = new Set(proposals.filter((candidate) => !["REJECTED", "WITHDRAWN"].includes(candidate.status)).map((candidate) => candidate.userId));
   const selectable = matching?.candidates.filter((candidate) => candidate.assessment.suitability === "AVAILABLE_NOW" && !proposedIds.has(candidate.userId)) ?? [];

   return (
      <div className="mx-auto max-w-4xl px-6 py-8">
         <Link href="/resources/requests" className="text-sm font-medium text-sky-600">← My Resource Requests</Link>
         {created && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Request submitted.</p>}
         {proposed && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Candidate proposed for Resource Manager review.</p>}
         {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
         <div className="mt-5 flex items-center justify-between gap-3">
            <h1 className="text-3xl font-bold text-[#16213e]">Resource Request #{request.id}</h1>
            <Badge variant={request.status === "FULFILLED" ? "success" : request.status === "REJECTED" || request.status === "CANCELLED" ? "danger" : "warning"}>
               {REQUEST_STATUS_LABEL[request.status]}
            </Badge>
         </div>
         <Card className="mt-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
               <div><dt className="text-slate-500">Project / team</dt><dd className="font-medium">{request.project.name} / {request.projectTeam?.name ?? "—"}</dd></div>
               <div><dt className="text-slate-500">Required role</dt><dd className="font-medium">{request.requiredStaffRole?.name ?? request.requestedProjectRole ?? "—"}</dd></div>
               <div><dt className="text-slate-500">Resources</dt><dd className="font-medium">{request._count.assignments} of {request.numberOfResources} filled</dd></div>
               <div><dt className="text-slate-500">Allocation</dt><dd className="font-medium">{request.allocationPercentage}% each</dd></div>
               <div><dt className="text-slate-500">Needed</dt><dd className="font-medium">{request.requiredFromDate.toLocaleDateString()} – {request.requiredUntilDate.toLocaleDateString()}</dd></div>
               <div><dt className="text-slate-500">Priority</dt><dd className="font-medium">{REQUEST_PRIORITY_LABEL[request.priority]}</dd></div>
               {request.reason && <div className="sm:col-span-2"><dt className="text-slate-500">Reason</dt><dd>{request.reason}</dd></div>}
               {request.comments && <div className="sm:col-span-2"><dt className="text-slate-500">Comments</dt><dd>{request.comments}</dd></div>}
               {request.rejectionReason && <div className="sm:col-span-2"><dt className="text-slate-500">Rejection reason</dt><dd>{request.rejectionReason}</dd></div>}
            </dl>
         </Card>
         {proposals.length > 0 && (
            <Card className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Proposed candidates</h2>
               <ul className="mt-3 space-y-2 text-sm">
                  {proposals.map((candidate) => (
                     <li key={candidate.id} className="flex justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
                        <span>{candidate.user.fullName} · {candidate.proposedAllocationPercentage}%</span>
                        <Badge variant={candidate.status === "ALLOCATED" ? "success" : "neutral"}>{candidate.status}</Badge>
                     </li>
                  ))}
               </ul>
            </Card>
         )}
         {canPropose && (
            <Card className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Propose a candidate</h2>
               <p className="mt-1 text-sm text-slate-500">Choose an available resource for Resource Manager review. Proposing does not allocate the resource.</p>
               {selectable.length > 0 ? (
                  <form action={proposeCandidateAction} className="mt-4 flex flex-wrap items-end gap-3">
                     <input type="hidden" name="resourceRequestId" value={id} />
                     <input type="hidden" name="proposedAllocationPercentage" value={request.allocationPercentage} />
                     <input type="hidden" name="proposedStartDate" value={request.requiredFromDate.toISOString().slice(0, 10)} />
                     <input type="hidden" name="proposedEndDate" value={request.requiredUntilDate.toISOString().slice(0, 10)} />
                     <label className="block text-sm font-medium text-slate-600">
                        Search/select candidate
                        <select name="userId" required defaultValue="" className="mt-1 block min-w-64 rounded-xl border border-slate-200 px-3 py-2 text-sm">
                           <option value="">Select available resource</option>
                           {selectable.map((candidate) => <option key={candidate.userId} value={candidate.userId}>{candidate.fullName} · {candidate.assessment.availableCapacity}% available</option>)}
                        </select>
                     </label>
                     <Button type="submit">Propose candidate</Button>
                  </form>
               ) : <p className="mt-3 text-sm text-slate-500">No fully available matching candidates remain.</p>}
            </Card>
         )}
      </div>
   );
}
