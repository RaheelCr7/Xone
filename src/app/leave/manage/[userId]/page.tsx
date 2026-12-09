import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import NoAccess from "@/components/NoAccess";
import Card from "@/components/ui/Card";
import SubmitButton from "@/components/ui/SubmitButton";
import { buttonClass } from "@/components/ui/buttonStyles";
import { hasEmployeeProfilePermission } from "@/lib/employeeProfile";
import { canManageLeave } from "@/lib/leave/leaveService";
import { getActiveLeaveTypes, getManagedLeave } from "@/lib/leave/leaveQueries";
import { resolveUserAvailability } from "@/lib/leave/availability";
import { formatCalendarDay, formatLeaveRange, localCalendarDay } from "@/lib/leave/leaveRules";
import { loadHolidaySet, workingWeekdays } from "@/lib/leave/leaveBalances";
import { countWorkingDays } from "@/lib/leave/workingDays";
import { AvailabilityBadge, LeaveStatusBadge, rangeText } from "../../LeaveBits";
import { cancelManagedLeaveAction, recordLeaveAction } from "./actions";

const input = "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

/**
 * Leave recorded on someone's behalf by a leave manager (Super Admin, or the `canManageLeave` permission), for
 * example maternity leave or leave an employee cannot request themselves. Recorded leave is approved at once and
 * reduces the person's availability wherever approved leave is read.
 */
export default async function ManageLeavePage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ error?: string; recorded?: string; cancelled?: string }> }) {
   const actor = await requireUser();
   const { userId } = await params;
   const { error, recorded, cancelled } = await searchParams;
   const uid = Number(userId);
   if (!canManageLeave(actor)) return <NoAccess title="Leave management unavailable" message="Your role does not include recording leave for other people." />;
   if (!Number.isSafeInteger(uid) || uid <= 0) return <NoAccess title="Employee unavailable" message="Employee not found or outside your leave visibility." />;

   const rows = await getManagedLeave(actor, uid);
   if (!rows) return <NoAccess title="Employee unavailable" message="Employee not found or outside your leave visibility." />;
   const [target, types, availability] = await Promise.all([
      prisma.user.findUnique({ where: { id: uid }, select: { id: true, fullName: true, jobTitle: true, isActive: true, department: { select: { name: true } } } }),
      getActiveLeaveTypes(),
      resolveUserAvailability(uid),
   ]);
   if (!target) return <NoAccess title="Employee unavailable" message="Employee not found or outside your leave visibility." />;

   const today = localCalendarDay();
   const todayMs = today.getTime();
   const years = rows.map((row) => row.startDate.getUTCFullYear()).concat(rows.map((row) => row.endDate.getUTCFullYear()), today.getUTCFullYear());
   const holidays = await loadHolidaySet(new Date(Date.UTC(Math.min(...years), 0, 1)), new Date(Date.UTC(Math.max(...years), 11, 31)));
   const weekdays = workingWeekdays();
   const current = rows.filter((row) => row.status === "APPROVED" && row.endDate.getTime() >= todayMs);
   const headline = availability.status === "ON_LEAVE" ? `On leave today (${availability.leave?.leaveType})`
      : availability.status === "PARTIAL" ? `Partially available today (${availability.leave?.leaveType})`
      : availability.status === "INACTIVE" ? "Inactive account" : "Available today";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link href={`/resources/${uid}`} className={`${buttonClass({ variant: "outline" })} inline-flex items-center gap-2 no-underline`} data-testid="manage-leave-back"><span aria-hidden>←</span> Resource profile</Link>
            {hasEmployeeProfilePermission(actor) && <Link href={`/admin/users/${uid}`} className="font-medium text-primary hover:underline">Employee profile</Link>}
            <Link href="/leave/team" className="font-medium text-primary hover:underline">Team leave calendar</Link>
         </div>
         <h1 className="mt-4 text-3xl font-bold text-ink">Leave for {target.fullName}</h1>
         <p className="mt-1 text-sm text-slate-500">
            {[target.jobTitle, target.department?.name].filter(Boolean).join(" · ") || "Employee"}. Leave you record here is approved immediately and lowers their availability in planning views.
         </p>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="leave-error">{error}</div>}
         {recorded && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave recorded and approved. {target.fullName} has been notified.</div>}
         {cancelled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">Leave cancelled.</div>}

         <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
               <div data-testid="managed-availability">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Availability</h2>
                  <div className="mt-3"><AvailabilityBadge status={availability.status} /></div>
                  <p className="mt-2 text-lg font-semibold text-ink">{headline}</p>
                  <p className="mt-3 text-sm text-slate-500">
                     {availability.nextApprovedLeave
                        ? `Next approved leave: ${formatLeaveRange({ startDate: availability.nextApprovedLeave.startDate, endDate: availability.nextApprovedLeave.endDate, startPortion: availability.nextApprovedLeave.startPortion, endPortion: "FULL_DAY" })} (${availability.nextApprovedLeave.leaveType})`
                        : "No upcoming approved leave."}
                  </p>
                  {current.length > 0 && (
                     <ul className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600" data-testid="managed-current-leave">
                        {current.map((row) => <li key={row.id}>{row.leaveType}: {rangeText(row)}</li>)}
                     </ul>
                  )}
               </div>
            </Card>

            <Card className="lg:col-span-2">
               <h2 className="text-lg font-semibold text-ink">Record leave</h2>
               <p className="mt-1 text-xs text-slate-500">For long leave such as maternity, give the first and last calendar day; weekends and company holidays inside the range are not counted. Up to a year at a time.</p>
               {!target.isActive ? <p className="mt-4 text-sm text-amber-700">This account has been removed, so no new leave can be recorded.</p> : (
                  <form action={recordLeaveAction} className="mt-4 grid gap-4 sm:grid-cols-2" data-testid="record-leave-form">
                     <input type="hidden" name="userId" value={uid} />
                     <label className="text-sm text-slate-600">Leave type
                        <select name="leaveTypeId" required className={input}>
                           {types.map((type) => <option key={type.id} value={type.id}>{type.name}{type.paid ? "" : " (unpaid)"}</option>)}
                        </select>
                     </label>
                     <div />
                     <label className="text-sm text-slate-600">From
                        <input type="date" name="startDate" required defaultValue={formatCalendarDay(today)} className={input} />
                     </label>
                     <label className="text-sm text-slate-600">First day
                        <select name="startPortion" className={input}>
                           <option value="FULL_DAY">Full day</option><option value="FIRST_HALF">First half only</option><option value="SECOND_HALF">Second half only</option>
                        </select>
                     </label>
                     <label className="text-sm text-slate-600">To (inclusive)
                        <input type="date" name="endDate" required className={input} />
                     </label>
                     <label className="text-sm text-slate-600">Last day
                        <select name="endPortion" className={input}>
                           <option value="FULL_DAY">Full day</option><option value="FIRST_HALF">First half only</option><option value="SECOND_HALF">Second half only</option>
                        </select>
                     </label>
                     <label className="text-sm text-slate-600 sm:col-span-2">Note (optional, visible only to {target.fullName} and you)
                        <textarea name="note" rows={2} maxLength={1000} className={input} />
                     </label>
                     <div className="sm:col-span-2"><SubmitButton data-testid="record-leave-submit" pendingLabel="Recording…">Record as approved</SubmitButton></div>
                  </form>
               )}
            </Card>
         </div>

         <Card className="mt-6 p-0">
            <h2 className="px-5 pt-4 text-lg font-semibold text-ink">Leave record</h2>
            {rows.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No leave on record for {target.fullName}.</p> : (
               <div className="overflow-x-auto">
                  <table className="mt-3 w-full text-left text-sm" data-testid="managed-leave-table">
                     <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <tr><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Working days</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Approved by</th><th className="px-5 py-3">Note</th><th className="px-5 py-3" /></tr>
                     </thead>
                     <tbody>
                        {rows.map((row) => (
                           <tr key={row.id} className="border-b border-slate-50 last:border-0" data-testid={`managed-leave-row-${row.id}`}>
                              <td className="px-5 py-3 text-ink">{rangeText(row)}</td>
                              <td className="px-5 py-3 text-slate-600">{countWorkingDays(row, holidays, weekdays)}</td>
                              <td className="px-5 py-3 text-slate-600">{row.leaveType}</td>
                              <td className="px-5 py-3"><LeaveStatusBadge status={row.status} /></td>
                              <td className="px-5 py-3 text-slate-500">{row.approverName ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{row.reason ?? "—"}</td>
                              <td className="px-5 py-3 text-right">
                                 {(row.status === "PENDING" || (row.status === "APPROVED" && row.endDate.getTime() >= todayMs)) && (
                                    <form action={cancelManagedLeaveAction}>
                                       <input type="hidden" name="userId" value={uid} />
                                       <input type="hidden" name="leaveRequestId" value={row.id} />
                                       <SubmitButton variant="danger" data-testid={`managed-leave-cancel-${row.id}`} pendingLabel="Cancelling…">Cancel</SubmitButton>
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
