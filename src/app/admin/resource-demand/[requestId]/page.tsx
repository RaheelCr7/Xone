import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getRequestById, REQUEST_STATUS_LABEL, REQUEST_PRIORITY_LABEL } from "@/lib/resourceRequests";
import { SUITABILITY_LABEL } from "@/lib/resourceCandidates";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import WarningBadge from "@/components/WarningBadge";
import { startReviewAction, rejectRequestAction, proposeCandidateAction, allocateCandidateAction, rejectCandidateAction } from "../../../resources/requests/actions";
import { scoreCandidatesForRequest } from "@/lib/resourceCandidateScoring";
import { canProposeToRequest } from "@/lib/requestVisibility";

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

const SUITABILITY_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   AVAILABLE_NOW: "success",
   PARTIALLY_AVAILABLE: "warning",
   AVAILABLE_SOON: "warning",
   CONFLICT: "danger",
};

export default async function RequestDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ requestId: string }>;
   searchParams: Promise<{ error?: string; reviewing?: string; proposed?: string; allocated?: string; candidateRejected?: string; confirmPropose?: string; userId?: string; allocation?: string }>;
}) {
   const user = await requireUser();
   const canManage = hasCapability(user, "canManageRequests");
   const canView = hasCapability(user, "canViewAllRequests") || canManage;

   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const { requestId } = await params;
   const reqId = Number(requestId);
   const sp = await searchParams;

   const request = await getRequestById(reqId);
   if (!request) return <div className="p-8 text-slate-500">Request not found.</div>;

    const scoredCandidates = await scoreCandidatesForRequest(reqId);

    const candidateWarnings = await Promise.all(
       scoredCandidates.map(async (c) => {
          const performance = await getAuthorizedPerformanceSummary(user, c.userId);
          return { ...c, warningStatus: performance?.warningStatus ?? null };
       }),
    );

    const hasRequiredSkills = (request.requiredSkills?.length ?? 0) > 0;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <Link href="/admin/resource-demand" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; Back to demand</Link>

         {sp.error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sp.error}</div>}
         {sp.allocated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Resource allocated.</div>}

         <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">Resource Request #{request.id}</h1>
               <p className="mt-1 text-sm text-slate-500">
                  {request.project.name} &middot; {request.projectTeam?.name ?? "—"} &middot; {request.requestedBy.fullName}
               </p>
            </div>
            <Badge variant={STATUS_VARIANT[request.status] ?? "neutral"}>
               {REQUEST_STATUS_LABEL[request.status]}
            </Badge>
         </div>

         {/* Requirement Overview */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Card>
               <p className="text-sm font-medium text-slate-500">Required</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{request.numberOfResources} resources</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Allocated</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{request.assignments.length}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Remaining</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{Math.max(0, request.numberOfResources - request.assignments.length)}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Allocation</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{request.allocationPercentage}%</p>
            </Card>
         </div>

         <Card className="mt-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
               <div>
                  <p className="text-sm font-medium text-slate-500">Role</p>
                  <p className="text-sm font-semibold text-[#16213e]">{request.requiredStaffRole?.name ?? "—"}</p>
               </div>
               <div>
                  <p className="text-sm font-medium text-slate-500">Dates</p>
                  <p className="text-sm font-semibold text-[#16213e]">
                     {request.requiredFromDate.toLocaleDateString()} &rarr; {request.requiredUntilDate.toLocaleDateString()}
                  </p>
               </div>
               <div>
                  <p className="text-sm font-medium text-slate-500">Priority</p>
                  <Badge variant={PRIORITY_VARIANT[request.priority] ?? "neutral"}>
                     {REQUEST_PRIORITY_LABEL[request.priority]}
                  </Badge>
               </div>
               {request.reason && (
                  <div className="col-span-full">
                     <p className="text-sm font-medium text-slate-500">Reason</p>
                     <p className="text-sm text-[#16213e]">{request.reason}</p>
                  </div>
               )}
               </div>
            </Card>

            {/* Required Skills */}
            {hasRequiredSkills && (
               <Card className="mt-4">
                  <p className="text-sm font-semibold text-[#16213e]">Required Skills</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                     {request.requiredSkills!.map((rs) => (
                        <div key={rs.id} className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5">
                           <span className="text-xs font-medium text-[#16213e]">{rs.skill.name}</span>
                           <Badge variant={rs.requirementType === "REQUIRED" ? "danger" : "warning"}>
                              {rs.requirementType === "REQUIRED" ? "Req" : "Pref"}
                           </Badge>
                           <span className="text-[10px] text-slate-500">{rs.minimumProficiency}</span>
                        </div>
                     ))}
                  </div>
               </Card>
            )}

            {/* Actions */}
            {canManage && request.status === "REQUESTED" && (
            <div className="mt-4 flex gap-3">
               <form action={startReviewAction}>
                  <input type="hidden" name="requestId" value={reqId} />
                  <Button type="submit">Start Review</Button>
               </form>
            </div>
         )}

         {/* Assigned Resources */}
         {request.assignments.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Allocated Resources</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Resource</th>
                           <th className="px-5 py-3 text-center">Allocation</th>
                           <th className="px-5 py-3">Start</th>
                           <th className="px-5 py-3">End</th>
                        </tr>
                     </thead>
                     <tbody>
                        {request.assignments.map((a) => (
                           <tr key={a.id} className="border-b border-slate-50 last:border-0">
                              <td className="px-5 py-3 font-medium text-[#16213e]">{a.user.fullName}</td>
                              <td className="px-5 py-3 text-center">{a.allocationPercentage}%</td>
                              <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-slate-500">
                                 {a.plannedReleaseDate ? a.plannedReleaseDate.toLocaleDateString() : "—"}
                              </td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}

         {/* Existing Candidates */}
         {request.candidates && request.candidates.length > 0 && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Proposed Candidates</h2>
               <Card className="mt-3 overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr>
                           <th className="px-5 py-3">Resource</th>
                           <th className="px-5 py-3 text-center">Proposed Alloc</th>
                           <th className="px-5 py-3">Start</th>
                           <th className="px-5 py-3">End</th>
                           <th className="px-5 py-3">Proposed By</th>
                           <th className="px-5 py-3">Status</th>
                           {canManage && <th className="px-5 py-3"></th>}
                        </tr>
                     </thead>
                     <tbody>
                        {request.candidates.map((c) => (
                           <tr key={c.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                              <td className="px-5 py-3 font-medium text-[#16213e]">{c.user.fullName}</td>
                              <td className="px-5 py-3 text-center">{c.proposedAllocationPercentage}%</td>
                              <td className="px-5 py-3 text-slate-500">{c.proposedStartDate?.toLocaleDateString() ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{c.proposedEndDate?.toLocaleDateString() ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{c.proposedBy?.fullName ?? "—"}</td>
                              <td className="px-5 py-3">
                                 <Badge variant={c.status === "ALLOCATED" ? "success" : c.status === "REJECTED" ? "danger" : "warning"}>
                                    {c.status}
                                 </Badge>
                              </td>
                              {canManage && (
                                 <td className="px-5 py-3">
                                    {c.status === "PROPOSED" && (
                                       <div className="flex gap-2">
                                          <form action={allocateCandidateAction}>
                                             <input type="hidden" name="candidateId" value={c.id} />
                                             <input type="hidden" name="resourceRequestId" value={reqId} />
                                             <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Allocate</Button>
                                          </form>
                                          <form action={rejectCandidateAction}>
                                             <input type="hidden" name="candidateId" value={c.id} />
                                             <input type="hidden" name="resourceRequestId" value={reqId} />
                                             <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Reject</Button>
                                          </form>
                                       </div>
                                    )}
                                 </td>
                              )}
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}
         {/* Candidate Matching */}
         {canProposeToRequest(user, request) && (
            <div className="mt-6">
               <h2 className="text-lg font-semibold text-[#16213e]">Candidate Matching</h2>
               {sp.confirmPropose && (
                  <Card className="mt-3">
                     <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        <strong>Warning:</strong> This would result in overallocation for user {sp.userId}.
                        <form action={proposeCandidateAction} className="mt-2">
                           <input type="hidden" name="resourceRequestId" value={reqId} />
                           <input type="hidden" name="userId" value={sp.userId} />
                           <input type="hidden" name="proposedAllocationPercentage" value={sp.allocation} />
                           <input type="hidden" name="proposedStartDate" value={request.requiredFromDate.toISOString().slice(0, 10)} />
                           <input type="hidden" name="proposedEndDate" value={request.requiredUntilDate.toISOString().slice(0, 10)} />
                           <input type="hidden" name="confirmed" value="true" />
                           <Button type="submit" variant="secondary">Confirm over-allocation</Button>
                        </form>
                     </div>
                  </Card>
               )}

                <Card className="mt-3 overflow-x-auto p-0">
                   <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                         <tr>
                            <th className="px-5 py-3">Resource</th>
                            <th className="px-5 py-3">Role</th>
                            {hasRequiredSkills && <th className="px-5 py-3 text-center">Skill Match</th>}
                            <th className="px-5 py-3 text-center">Overall</th>
                            <th className="px-5 py-3 text-center">Available</th>
                            <th className="px-5 py-3">Available From</th>
                            <th className="px-5 py-3">KPI</th>
                            <th className="px-5 py-3">Suitability</th>
                            <th className="px-5 py-3"></th>
                         </tr>
                      </thead>
                      <tbody>
                         {candidateWarnings.map((c) => (
                            <tr key={c.userId} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                               <td className="px-5 py-3">
                                  <div className="flex items-center gap-2">
                                     <Avatar name={c.fullName} size={24} />
                                     <span className="font-medium text-[#16213e]">{c.fullName}</span>
                                  </div>
                               </td>
                               <td className="px-5 py-3 text-slate-500">{c.roleName ?? "—"}</td>
                               {hasRequiredSkills && (
                                  <td className="px-5 py-3 text-center">
                                     <span className={`text-xs font-medium ${
                                        c.skillMatch.skillMatchPercentage >= 80 ? "text-emerald-600" :
                                        c.skillMatch.skillMatchPercentage >= 50 ? "text-amber-600" : "text-rose-600"
                                     }`}>
                                        {c.skillMatch.skillMatchPercentage}%
                                     </span>
                                  </td>
                               )}
                               <td className="px-5 py-3 text-center">
                                  <span className={`text-xs font-bold ${
                                     c.score.overall >= 70 ? "text-emerald-600" :
                                     c.score.overall >= 40 ? "text-amber-600" : "text-rose-600"
                                  }`}>
                                     {c.score.overall}%
                                  </span>
                               </td>
                               <td className="px-5 py-3 text-center font-medium">{c.availability.availableCapacity}%</td>
                               <td className="px-5 py-3 text-slate-500">
                                  {c.availability.availableFromDate ? c.availability.availableFromDate.toLocaleDateString() : "—"}
                               </td>
                               <td className="px-5 py-3">
                                  <WarningBadge status={c.warningStatus} />
                               </td>
                               <td className="px-5 py-3">
                                  <Badge variant={SUITABILITY_VARIANT[c.availability.suitability] ?? "neutral"}>
                                     {SUITABILITY_LABEL[c.availability.suitability]}
                                  </Badge>
                                  {c.leaveConflicts.length > 0 && (
                                     <div className="mt-1" data-testid={`leave-conflict-${c.userId}`}>
                                        <Badge variant="warning">On approved leave in window</Badge>
                                        <p className="mt-1 text-xs text-slate-500">{c.leaveConflicts.map((span) => span.label).join("; ")}</p>
                                     </div>
                                  )}
                               </td>
                               <td className="px-5 py-3">
                                 {canProposeToRequest(user, request) && c.availability.suitability !== "CONFLICT" && (
                                    <form action={proposeCandidateAction} className="flex gap-1">
                                       <input type="hidden" name="resourceRequestId" value={reqId} />
                                       <input type="hidden" name="userId" value={c.userId} />
                                       <input type="hidden" name="proposedAllocationPercentage" value={request.allocationPercentage} />
                                       <input type="hidden" name="proposedStartDate" value={request.requiredFromDate.toISOString().slice(0, 10)} />
                                       <input type="hidden" name="proposedEndDate" value={request.requiredUntilDate.toISOString().slice(0, 10)} />
                                       <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Propose</Button>
                                    </form>
                                 )}
                              </td>
                           </tr>
                        ))}
                        {candidateWarnings.length === 0 && (
                           <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">No matching candidates found.</td></tr>
                        )}
                     </tbody>
                  </table>
               </Card>
            </div>
         )}

         {/* Reject Request */}
         {canManage && request.status !== "REJECTED" && request.status !== "CANCELLED" && request.status !== "FULFILLED" && (
            <Card className="mt-6">
               <p className="text-sm font-semibold text-[#16213e]">Reject Request</p>
               <form action={rejectRequestAction} className="mt-2 flex flex-wrap items-end gap-3">
                  <input type="hidden" name="requestId" value={reqId} />
                  <label className="block flex-1">
                     <input
                        name="rejectionReason"
                        required
                        placeholder="Reason for rejection"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <Button type="submit" variant="secondary">Reject</Button>
               </form>
            </Card>
         )}
      </div>
   );
}
