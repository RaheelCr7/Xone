import GlimpseEmployees from "@/components/GlimpseEmployees";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { localCalendarDay } from "@/lib/leave/leaveRules";
import { glimpseWindow } from "@/lib/projectGlimpse";
import { getAuthorizedProjectGlimpse } from "@/lib/resource/projectGlimpse";
import { buttonClass } from "@/components/ui/buttonStyles";

export default async function ProjectGlimpse({ searchParams }: { searchParams: Promise<{ past?: string; future?: string }> }) {
  const actor = await requireUser();
  const sp = await searchParams;
  const today = localCalendarDay(new Date());
  const { past, future, months } = glimpseWindow(today, sp.past, sp.future);
  const projects = await getAuthorizedProjectGlimpse(actor, months);
  return <main className="mx-auto max-w-[100rem] px-4 py-8 sm:px-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Home</p><h1 className="mt-2 text-3xl font-bold text-ink">Project Glimpse</h1><p className="mt-2 text-sm text-slate-600">See who is assigned to each project, month by month.</p></div>

    </div>
    <form action="/project-glimpse" className="mt-5 flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-surface p-4" aria-label="Month range filters">
      <label className="text-xs font-semibold text-slate-600">Past months<input type="number" name="past" min="0" max="24" step="1" required defaultValue={past} className="mt-2 block min-h-11 w-36 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-ink focus:outline-primary" /></label>
      <div className="pb-3 text-sm font-medium text-ink">+ current month +</div>
      <label className="text-xs font-semibold text-slate-600">Future months<input type="number" name="future" min="0" max="24" step="1" required defaultValue={future} className="mt-2 block min-h-11 w-36 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-ink focus:outline-primary" /></label>
      <button type="submit" className={buttonClass({ variant: "primary" })}>Apply</button>
      <Link href="/project-glimpse" className={buttonClass({ variant: "outline" })}>Reset</Link>
      <p className="w-full text-xs text-slate-500">Choose 0–24 months in each direction. The current month is always included. Showing {months.length} months.</p>
    </form>
    <div className="my-5 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600"><p>{months[0].label} – {months.at(-1)!.label}</p><p>{projects.length} projects · Employees within your permitted visibility</p></div>
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-surface">
      <table className="w-full border-separate border-spacing-0 text-left text-sm" style={{ minWidth: `${12 + months.length * 7}rem` }} data-testid="project-glimpse-table">
        <caption className="sr-only">Employees assigned to projects by month</caption>
        <thead><tr><th scope="col" className="sticky left-0 z-20 w-48 min-w-48 border-b border-r border-slate-200 bg-slate-50 p-4 font-semibold text-ink">Project</th>{months.map(month => <th key={month.key} scope="col" className={`min-w-28 border-b border-r border-slate-200 p-4 font-semibold text-ink ${month.key === today.toISOString().slice(0, 7) ? "bg-primary-soft" : "bg-slate-50"}`}>{month.label}{month.key === today.toISOString().slice(0, 7) && <span className="mt-1 block text-xs font-normal text-primary">Current month</span>}</th>)}</tr></thead>
        <tbody>{projects.map(project => <tr key={project.id}><th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-surface p-4 align-top font-semibold text-ink">{project.name}</th>{project.cells.map((people, index) => <td key={months[index].key} className="border-b border-r border-slate-200 p-3 align-top">
          {people.length ? <GlimpseEmployees project={project.name} month={months[index].label} people={people} /> : <span className="block py-3 text-center text-sm text-slate-400" aria-label="0 employees">0</span>}
        </td>)}</tr>)}</tbody>
      </table>
      {!projects.length && <p className="p-10 text-center text-sm text-slate-600">No visible assignments during these months.</p>}
    </div>
    <p className="mt-4 text-xs leading-5 text-slate-500">Click an employee count to view names and roles. An employee appears in each month their assignment overlaps, including scheduled assignments and leadership bookings. Release dates and project end dates limit the period shown. Time off does not end a project assignment.</p>
  </main>;
}
