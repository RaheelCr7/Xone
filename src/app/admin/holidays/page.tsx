import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import SubmitButton from "@/components/ui/SubmitButton";
import { formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";
import { parseWorkingWeekdays } from "@/lib/leave/workingDays";
import { addHolidayAction, removeHolidayAction } from "./actions";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ error?: string; added?: string; removed?: string; year?: string }> }) {
   await requireCapability("canManageLeaveTypes");
   const sp = await searchParams;
   const thisYear = localCalendarDay().getUTCFullYear();
   const year = Number(sp.year) >= 2000 && Number(sp.year) <= 2100 ? Number(sp.year) : thisYear;
   const holidays = await prisma.holiday.findMany({ where: { date: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } }, orderBy: { date: "asc" } });
   const weekdays = parseWorkingWeekdays(process.env.WORKING_DAYS);
   const input = "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Company holidays</h1>
         <p className="mt-1 text-sm text-slate-500">Holidays and weekends are not counted against leave allowances. Working week: <strong>{weekdays.map((day) => DAY_NAMES[day]).join(", ")}</strong> (set with the <code>WORKING_DAYS</code> environment variable).</p>
         {sp.error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700" data-testid="leave-error">{sp.error}</div>}
         {(sp.added || sp.removed) && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700" data-testid="leave-success">{sp.added ? "Holiday added." : "Holiday removed."}</div>}

         <Card className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Add a holiday</h2>
            <form action={addHolidayAction} className="mt-3 grid gap-3 sm:grid-cols-4">
               <label className="text-sm text-slate-600">Date<input type="date" name="date" required className={input} /></label>
               <label className="text-sm text-slate-600 sm:col-span-2">Name<input name="name" required maxLength={80} className={input} placeholder="Eid al-Fitr" /></label>
               <div className="flex items-end"><SubmitButton pendingLabel="Adding…">Add holiday</SubmitButton></div>
            </form>
         </Card>

         <div className="mt-6 flex items-center gap-3 text-sm">
            <a href={`/admin/holidays?year=${year - 1}`} className="text-sky-700">&larr; {year - 1}</a>
            <strong className="text-[#16213e]">{year}</strong>
            <a href={`/admin/holidays?year=${year + 1}`} className="text-sky-700">{year + 1} &rarr;</a>
         </div>
         <Card className="mt-3 p-0">
            {holidays.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500" data-testid="holidays-empty">No holidays are set for {year}. Add the public holidays your team takes so they are not charged as leave.</p> : (
               <table className="w-full text-left text-sm" data-testid="holidays-table">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Day</th><th className="px-5 py-3">Holiday</th><th className="px-5 py-3" /></tr></thead>
                  <tbody>
                     {holidays.map((holiday) => (
                        <tr key={holiday.id} className="border-b border-slate-50 last:border-0">
                           <td className="px-5 py-3 font-mono text-xs">{formatCalendarDay(holiday.date)}</td>
                           <td className="px-5 py-3 text-slate-500">{DAY_NAMES[holiday.date.getUTCDay() === 0 ? 7 : holiday.date.getUTCDay()]}</td>
                           <td className="px-5 py-3 font-medium text-[#16213e]">{holiday.name}</td>
                           <td className="px-5 py-3 text-right"><form action={removeHolidayAction}><input type="hidden" name="id" value={holiday.id} /><SubmitButton variant="danger" pendingLabel="Removing…">Remove</SubmitButton></form></td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            )}
         </Card>
      </div>
   );
}
