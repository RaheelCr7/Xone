import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { getLeaveCalendar } from "@/lib/leave/leaveQueries";
import { addCalendarDays, availabilityOnDay, formatCalendarDay, localCalendarDay, LeaveRuleError, type LeaveRecord, type LeaveStatusValue } from "@/lib/leave/leaveRules";
import { LeaveStatusBadge, rangeText } from "../LeaveBits";

const STATUSES: LeaveStatusValue[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];

export default async function TeamLeavePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
   const user = await requireUser();
   const q = await searchParams;
   const num = (value: string | undefined) => (value && Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined);
   const status = STATUSES.find((s) => s === q.status);
   const today = localCalendarDay();
   const view = q.view === "month" ? "month" : "list";
   const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") ? (q.month as string) : formatCalendarDay(today).slice(0, 7);
   const [monthYear, monthNumber] = monthKey.split("-").map(Number);
   const monthStart = new Date(Date.UTC(monthYear, monthNumber - 1, 1));
   const monthEnd = new Date(Date.UTC(monthYear, monthNumber, 0));
   const from = view === "month" ? formatCalendarDay(monthStart) : (q.from ?? formatCalendarDay(today));
   const to = view === "month" ? formatCalendarDay(monthEnd) : (q.to ?? formatCalendarDay(addCalendarDays(today, 30)));

   let error: string | null = null;
   let calendar: Awaited<ReturnType<typeof getLeaveCalendar>> | null = null;
   try {
      calendar = await getLeaveCalendar(user, { from, to, projectId: num(q.projectId), departmentId: num(q.departmentId), leaveTypeId: num(q.leaveTypeId), status });
   } catch (e) {
      if (e instanceof LeaveRuleError) error = e.message; else throw e;
   }
   const [types, departments, projects] = await Promise.all([
      prisma.leaveType.findMany({ orderBy: { displayOrder: "asc" }, select: { id: true, name: true } }),
      prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
      withAutomaticRelations(prisma.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })),
   ]);
   const approvedByUser = new Map<number, { name: string; records: LeaveRecord[] }>();
   for (const row of calendar?.rows ?? []) {
      if (row.status !== "APPROVED") continue;
      const entry = approvedByUser.get(row.userId) ?? { name: row.userName, records: [] };
      entry.records.push({ id: row.id, leaveTypeName: row.leaveType, startDate: row.startDate, endDate: row.endDate, startPortion: row.startPortion, endPortion: row.endPortion });
      approvedByUser.set(row.userId, entry);
   }
   const todayStatus = [...approvedByUser.values()].map((entry) => ({ name: entry.name, status: availabilityOnDay(today, entry.records).status }));
   const onLeaveToday = todayStatus.filter((entry) => entry.status === "ON_LEAVE");
   const partlyAwayToday = todayStatus.filter((entry) => entry.status === "PARTIAL");

   const sel = "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-ink">Team leave</h1>
         <p className="mt-1 text-sm text-slate-500">
            {calendar?.orgWide ? "Organization-wide leave." : "Leave for people you lead or manage, and requests routed to you."} Reasons are private to the requester and approver.
         </p>

         <Card className="mt-6">
            <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="leave-filters">
               <label className="text-sm text-slate-600">From<input type="date" name="from" defaultValue={from} className={sel} /></label>
               <label className="text-sm text-slate-600">To<input type="date" name="to" defaultValue={to} className={sel} /></label>
               <label className="text-sm text-slate-600">Leave type
                  <select name="leaveTypeId" defaultValue={q.leaveTypeId ?? ""} className={sel}><option value="">All</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
               </label>
               <label className="text-sm text-slate-600">Status
                  <select name="status" defaultValue={q.status ?? ""} className={sel}><option value="">All visible</option>{STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}</select>
               </label>
               <label className="text-sm text-slate-600">Project
                  <select name="projectId" defaultValue={q.projectId ?? ""} className={sel}><option value="">All</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
               </label>
               <label className="text-sm text-slate-600">Department
                  <select name="departmentId" defaultValue={q.departmentId ?? ""} className={sel}><option value="">All</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
               </label>
               <div className="flex items-end"><Button type="submit" variant="secondary">Apply filters</Button></div>
            </form>
         </Card>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" data-testid="leave-view-toggle">
            <a href="/leave/team" className={`rounded-full px-3 py-1 ${view === "list" ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>List</a>
            <a href="/leave/team?view=month" className={`rounded-full px-3 py-1 ${view === "month" ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}>Month</a>
            <a href={`/leave/team/export?${new URLSearchParams(Object.entries({ from, to, ...(q.projectId ? { projectId: q.projectId } : {}), ...(q.departmentId ? { departmentId: q.departmentId } : {}), ...(q.leaveTypeId ? { leaveTypeId: q.leaveTypeId } : {}), ...(q.status ? { status: q.status } : {}) })).toString()}`} className="ml-auto rounded-full bg-slate-100 px-3 py-1 text-slate-600 hover:bg-slate-200" data-testid="export-leave">Export CSV</a>
            {view === "month" && (
               <span className="ml-2 flex items-center gap-2">
                  <a href={`/leave/team?view=month&month=${formatCalendarDay(new Date(Date.UTC(monthYear, monthNumber - 2, 1))).slice(0, 7)}`} className="text-sky-700">&larr;</a>
                  <strong className="text-ink" data-testid="leave-month-label">{monthStart.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
                  <a href={`/leave/team?view=month&month=${formatCalendarDay(new Date(Date.UTC(monthYear, monthNumber, 1))).slice(0, 7)}`} className="text-sky-700">&rarr;</a>
               </span>
            )}
         </div>

         {calendar && view === "month" && (
            <Card className="mt-4 overflow-x-auto p-3">
               <div className="grid min-w-[42rem] grid-cols-7 gap-px rounded-xl bg-slate-200 text-xs" data-testid="leave-month-grid">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <div key={name} className="bg-slate-50 px-2 py-1.5 font-medium text-slate-500">{name}</div>)}
                  {Array.from({ length: ((monthStart.getUTCDay() + 6) % 7) }, (_, i) => <div key={`pad${i}`} className="min-h-[5rem] bg-slate-50" />)}
                  {Array.from({ length: monthEnd.getUTCDate() }, (_, i) => {
                     const day = new Date(Date.UTC(monthYear, monthNumber - 1, i + 1));
                     const people = new Map<number, { name: string; status: LeaveStatusValue }>();
                     for (const row of calendar!.rows) {
                        if (row.status !== "APPROVED" && row.status !== "PENDING") continue;
                        if (row.startDate.getTime() <= day.getTime() && row.endDate.getTime() >= day.getTime()) people.set(row.userId, { name: row.userName, status: row.status });
                     }
                     const list = [...people.values()];
                     const isToday = day.getTime() === today.getTime();
                     return (
                        <div key={i} className={`min-h-[5rem] bg-surface px-2 py-1.5 ${isToday ? "ring-2 ring-inset ring-sky-300" : ""}`} data-testid={`leave-day-${formatCalendarDay(day)}`}>
                           <div className="text-slate-400">{i + 1}</div>
                           {list.slice(0, 3).map((person) => <div key={person.name} className={`mt-0.5 truncate rounded px-1 ${person.status === "APPROVED" ? "bg-sky-100 text-sky-800" : "bg-amber-50 text-amber-700"}`} title={`${person.name} (${person.status.toLowerCase()})`}>{person.name}</div>)}
                           {list.length > 3 && <div className="mt-0.5 text-slate-400">+{list.length - 3} more</div>}
                        </div>
                     );
                  })}
               </div>
               <p className="mt-2 text-xs text-slate-400">Blue = approved, amber = waiting for approval.</p>
            </Card>
         )}

         {calendar && view === "list" && (
            <>
               <p className="mt-6 text-sm text-slate-600" data-testid="on-leave-today">On leave today: <strong>{onLeaveToday.length === 0 ? "nobody in your view" : onLeaveToday.map((entry) => entry.name).join(", ")}</strong>
                  {partlyAwayToday.length > 0 && <span data-testid="partly-away-today"> &middot; Partly away (half day): <strong>{partlyAwayToday.map((entry) => entry.name).join(", ")}</strong></span>}</p>
               <Card className="mt-3 p-0">
                  {calendar.rows.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500" data-testid="team-leave-empty">No leave in this window. Try a wider date range, or switch to the Month view.</p> : (
                     <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm" data-testid="team-leave-table">
                           <thead className="border-b border-slate-100 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Person</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Status</th></tr></thead>
                           <tbody>
                              {calendar.rows.map((row) => (
                                 <tr key={row.id} className="border-b border-slate-50 last:border-0">
                                    <td className="px-5 py-3 font-medium text-ink">{row.userName}</td>
                                    <td className="px-5 py-3">{rangeText(row)}</td>
                                    <td className="px-5 py-3 text-slate-600">{row.leaveType}</td>
                                    <td className="px-5 py-3"><LeaveStatusBadge status={row.status} /></td>
                                 </tr>
                              ))}
                           </tbody>
                        </table>
                     </div>
                  )}
               </Card>
            </>
         )}
      </div>
   );
}
