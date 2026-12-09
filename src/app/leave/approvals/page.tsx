import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import SubmitButton from "@/components/ui/SubmitButton";
import { getApprovalQueue } from "@/lib/leave/leaveQueries";
import { decideLeaveAction, reassignLeaveAction } from "../actions";
import { LeaveStatusBadge, rangeText } from "../LeaveBits";

export default async function LeaveApprovalsPage({ searchParams }: { searchParams: Promise<{ error?: string; approved?: string; rejected?: string; reassigned?: string }> }) {
   const user = await requireUser();
   const { error, approved, rejected, reassigned } = await searchParams;
   const { pending, recent } = await getApprovalQueue(user);
   const isLeaveAdmin = hasCapability(user, "canManageLeaveTypes");
   const [candidates, stuck] = await Promise.all([
      withAutomaticRelations(prisma.user.findMany({ where: { isActive: true, isSuspended: false, roleId: { not: null } }, select: userRef, orderBy: { fullName: "asc" }, take: 500 })),
      isLeaveAdmin
         ? prisma.leaveRequest.findMany({ where: { status: "PENDING", OR: [{ approverId: null }, { approver: { isActive: false } }, { approver: { isSuspended: true } }] }, include: { user: { select: { fullName: true, id: true } }, leaveType: { select: { name: true } }, approver: { select: { fullName: true } } }, orderBy: { startDate: "asc" }, take: 50 })
         : Promise.resolve([]),
   ]);
   const handover = (requestId: number, requesterId: number) => (
      <form action={reassignLeaveAction} className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
         <input type="hidden" name="leaveRequestId" value={requestId} />
         <label>Not the right person? Hand it to
            <select name="newApproverId" required defaultValue="" className="ml-2 rounded-lg border border-slate-200 px-2 py-1 text-xs" data-testid={`handover-select-${requestId}`}>
               <option value="" disabled>Choose approver…</option>
               {candidates.filter((candidate) => candidate.id !== requesterId && candidate.id !== user.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.fullName}</option>)}
            </select>
         </label>
         <SubmitButton variant="outline" pendingLabel="Handing over…" data-testid={`handover-${requestId}`}>Hand over</SubmitButton>
      </form>
   );

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-ink">Leave Approvals</h1>
         <p className="mt-1 text-sm text-slate-500">Requests from people who report to you. Rejecting requires a reason.</p>
         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="leave-error">{error}</div>}
         {approved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave approved.</div>}
         {rejected && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave rejected.</div>}
         {reassigned && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Request handed to the new approver.</div>}

         <h2 className="mt-8 text-lg font-semibold text-ink">Waiting for you ({pending.length})</h2>
         {pending.length === 0 && <Card className="mt-3"><p className="text-sm text-slate-500" data-testid="no-pending-leave">Nothing is waiting for your decision.</p></Card>}
         {pending.map((row) => (
            <Card key={row.id} className="mt-3">
            <div data-testid={`approval-${row.id}`}>
               <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                     <p className="font-semibold text-ink">{row.userName}</p>
                     <p className="text-sm text-slate-600">{row.leaveType} &middot; {rangeText(row)}</p>
                     {row.reason && <p className="mt-2 text-sm text-slate-500" data-testid="approval-reason">Reason: {row.reason}</p>}
                  </div>
                  <LeaveStatusBadge status={row.status} />
               </div>
               <form action={decideLeaveAction} className="mt-4 flex flex-wrap items-end gap-3">
                  <input type="hidden" name="leaveRequestId" value={row.id} />
                  <label className="min-w-[16rem] flex-1 text-sm text-slate-600">Comment (required to reject)
                     <input name="comment" maxLength={1000} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <SubmitButton name="decision" value="APPROVED" data-testid={`approve-${row.id}`}>Approve</SubmitButton>
                  <SubmitButton name="decision" value="REJECTED" variant="danger" data-testid={`reject-${row.id}`}>Reject</SubmitButton>
               </form>
               {handover(row.id, row.userId)}
            </div>
            </Card>
         ))}

         {isLeaveAdmin && stuck.length > 0 && (
            <>
               <h2 className="mt-8 text-lg font-semibold text-ink">Stuck with an approver who is no longer active ({stuck.length})</h2>
               <p className="text-xs text-slate-500">As a leave administrator you can hand these to a new approver.</p>
               {stuck.map((row) => (
                  <Card key={row.id} className="mt-3">
                     <div data-testid={`stuck-${row.id}`}>
                        <p className="font-semibold text-ink">{row.user.fullName}</p>
                        <p className="text-sm text-slate-600">{row.leaveType.name} &middot; {rangeText(row)} &middot; approver: {row.approver?.fullName ?? "none"}</p>
                        {handover(row.id, row.user.id)}
                     </div>
                  </Card>
               ))}
            </>
         )}

         <h2 className="mt-8 text-lg font-semibold text-ink">Recently decided</h2>
         <Card className="mt-3 p-0">
            {recent.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No decisions yet.</p> : (
               <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Person</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Comment</th></tr></thead>
                     <tbody>
                        {recent.map((row) => (
                           <tr key={row.id} className="border-b border-slate-50 last:border-0">
                              <td className="px-5 py-3">{row.userName}</td><td className="px-5 py-3">{rangeText(row)}</td><td className="px-5 py-3 text-slate-600">{row.leaveType}</td>
                              <td className="px-5 py-3"><LeaveStatusBadge status={row.status} /></td><td className="px-5 py-3 text-slate-500">{row.decisionComment ?? "—"}</td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </div>
            )}
         </Card>
      </div>
   );
}
