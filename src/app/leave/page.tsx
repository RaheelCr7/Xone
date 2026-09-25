import { requireUser } from "@/lib/auth";
import Card from "@/components/ui/Card";
import SubmitButton from "@/components/ui/SubmitButton";
import { getActiveLeaveTypes, getMyLeave } from "@/lib/leave/leaveQueries";
import { formatCalendarDay, formatLeaveRange, localCalendarDay } from "@/lib/leave/leaveRules";
import { cancelLeaveAction, submitLeaveAction } from "./actions";
import { AvailabilityBadge, LeaveStatusBadge, rangeText } from "./LeaveBits";
import Link from "next/link";

export default async function MyLeavePage({ searchParams }: { searchParams: Promise<{ error?: string; submitted?: string; cancelled?: string }> }) {
   const user = await requireUser();
   const { error, submitted, cancelled } = await searchParams;
   const [{ requests, availability }, types] = await Promise.all([getMyLeave(user), getActiveLeaveTypes()]);
   const today = formatCalendarDay(localCalendarDay());
   const todayMs = localCalendarDay().getTime();

   const headline = availability.status === "ON_LEAVE" ? `On leave today (${availability.leave?.leaveType})`
      : availability.status === "PARTIAL" ? `Partially available today: away in the ${availability.leave?.portion === "FIRST_HALF" ? "morning" : "afternoon"} (${availability.leave?.leaveType})`
      : "Currently available";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">My Leave</h1>
               <p className="mt-1 text-sm text-slate-500">Request time off and track approvals. Your availability is derived from approved leave.</p>
            </div>
            <Link href="/leave/team" className="text-sm font-medium text-sky-700 hover:text-sky-900">Team leave calendar</Link>
         </div>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="leave-error">{error}</div>}
         {submitted && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave request submitted for approval.</div>}
         {cancelled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave request cancelled.</div>}

         <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
            <div data-testid="my-availability">
               <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">My availability</h2>
               <div className="mt-3 flex items-center gap-2"><AvailabilityBadge status={availability.status} /></div>
               <p className="mt-2 text-lg font-semibold text-[#16213e]" data-testid="my-availability-headline">{headline}</p>
               <p className="mt-3 text-sm text-slate-500" data-testid="my-next-leave">
                  {availability.nextApprovedLeave
                     ? `Next approved leave: ${formatLeaveRange({ startDate: availability.nextApprovedLeave.startDate, endDate: availability.nextApprovedLeave.endDate, startPortion: availability.nextApprovedLeave.startPortion, endPortion: "FULL_DAY" })} (${availability.nextApprovedLeave.leaveType})`
                     : "No upcoming approved leave."}
               </p>
            </div>
            </Card>

            <Card className="lg:col-span-2">
               <h2 className="text-lg font-semibold text-[#16213e]">Request leave</h2>
               <form action={submitLeaveAction} className="mt-4 grid gap-4 sm:grid-cols-2" data-testid="leave-form">
                  <label className="text-sm text-slate-600">Leave type
                     <select name="leaveTypeId" required className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                        {types.map((type) => <option key={type.id} value={type.id}>{type.name}{type.paid ? "" : " (unpaid)"}</option>)}
                     </select>
                  </label>
                  <div />
                  <label className="text-sm text-slate-600">From
                     <input type="date" name="startDate" required min={today} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <label className="text-sm text-slate-600">First day
                     <select name="startPortion" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                        <option value="FULL_DAY">Full day</option><option value="FIRST_HALF">First half only</option><option value="SECOND_HALF">Second half only</option>
                     </select>
                  </label>
                  <label className="text-sm text-slate-600">To (inclusive)
                     <input type="date" name="endDate" required min={today} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <label className="text-sm text-slate-600">Last day
                     <select name="endPortion" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                        <option value="FULL_DAY">Full day</option><option value="FIRST_HALF">First half only</option><option value="SECOND_HALF">Second half only</option>
                     </select>
                  </label>
                  <label className="text-sm text-slate-600 sm:col-span-2">Reason (optional, visible only to you and your approver)
                     <textarea name="reason" rows={2} maxLength={1000} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  </label>
                  <div className="sm:col-span-2"><SubmitButton data-testid="leave-submit" pendingLabel="Submitting…">Submit for approval</SubmitButton></div>
               </form>
            </Card>
         </div>

         <Card className="mt-6 p-0">
            <h2 className="px-5 pt-4 text-lg font-semibold text-[#16213e]">My requests</h2>
            {requests.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">You have not requested any leave yet.</p> : (
               <div className="overflow-x-auto">
                  <table className="mt-3 w-full text-left text-sm" data-testid="my-leave-table">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Approver</th><th className="px-5 py-3">Decision comment</th><th className="px-5 py-3" /></tr>
                     </thead>
                     <tbody>
                        {requests.map((row) => (
                           <tr key={row.id} className="border-b border-slate-50 last:border-0" data-testid={`leave-row-${row.id}`}>
                              <td className="px-5 py-3 text-[#16213e]">{rangeText(row)}</td>
                              <td className="px-5 py-3 text-slate-600">{row.leaveType}</td>
                              <td className="px-5 py-3"><LeaveStatusBadge status={row.status} /></td>
                              <td className="px-5 py-3 text-slate-500">{row.approverName ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{row.decisionComment ?? "—"}</td>
                              <td className="px-5 py-3 text-right">
                                 {(row.status === "PENDING" || (row.status === "APPROVED" && row.endDate.getTime() >= todayMs)) && (
                                    <form action={cancelLeaveAction}>
                                       <input type="hidden" name="leaveRequestId" value={row.id} />
                                       <SubmitButton variant="danger" data-testid={`leave-cancel-${row.id}`} pendingLabel="Cancelling…">Cancel</SubmitButton>
                                    </form>
                                 )}
                              </td>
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
