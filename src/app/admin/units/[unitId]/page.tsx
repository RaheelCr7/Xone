import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { getUnitDetail } from "@/lib/units";
import { setUnitHeadAction } from "../actions";
import Card from "@/components/ui/Card";
import UnitHeadPicker from "@/components/UnitHeadPicker";
import { Stat, UnitIcon, toneOf } from "@/components/UnitsBits";

export default async function AdminUnitPage({ params, searchParams }: { params: Promise<{ unitId: string }>; searchParams: Promise<{ error?: string }> }) {
   await requireCapability("canManageDepartments");
   const { unitId } = await params;
   const { error } = await searchParams;
   const detail = Number.isInteger(Number(unitId)) ? await getUnitDetail(Number(unitId)) : null;
   if (!detail) notFound();
   const { summary } = detail;
   const style = toneOf(summary.tone);

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <Link href="/admin/units" className="text-sm font-medium text-sky-700 hover:text-sky-900">&larr; All units</Link>

         <div className={`mt-3 flex flex-wrap items-center gap-4 rounded-3xl p-5 shadow-[var(--shadow-card)] ${style.tile}`}>
            <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${style.chip}`}><UnitIcon tone={summary.tone} className="h-7 w-7" /></span>
            <div className="min-w-0 flex-1">
               <h1 className={`text-2xl font-bold ${style.text}`}>{summary.name}</h1>
               <p className="text-sm text-slate-600">{summary.head ? `Head: ${summary.head.fullName}` : "No head set yet"}</p>
            </div>
         </div>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="unit-stats">
            <Stat label="People" value={summary.people} />
            <Stat label="Allocated" value={`${summary.allocatedPercent}%`} />
            <Stat label="Projects" value={summary.projectCount} />
            <Stat label="On bench" value={summary.bench} />
         </div>

         <Card className="mt-4">
            <UnitHeadPicker unitId={summary.id} headUserId={summary.head?.id ?? null} candidates={detail.candidates} action={setUnitHeadAction} />
         </Card>

         <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
               <h2 className="text-lg font-semibold text-ink">Projects</h2>
               {detail.projects.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No projects in this unit yet. Open a project and choose this unit in its details.</p>
               ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                     {detail.projects.map((project) => (
                        <li key={project.id} className="flex items-center gap-3 py-2.5 text-sm">
                           <Link href={`/admin/projects/${project.id}`} className="min-w-0 flex-1 truncate font-medium text-sky-700 hover:text-sky-900">{project.name}</Link>
                           <span className="shrink-0 text-xs text-slate-500">{project.people} people</span>
                           <span className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-slate-100 sm:block" role="img" aria-label={`${project.averageAllocation}% average allocation`}>
                              <span className={`block h-full rounded-full ${style.bar}`} style={{ width: `${Math.min(100, project.averageAllocation)}%` }} />
                           </span>
                        </li>
                     ))}
                  </ul>
               )}
            </Card>

            <div className="space-y-4">
               <Card>
                  <h2 className="text-lg font-semibold text-ink">Departments</h2>
                  {detail.departments.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500">No departments yet. Choose this unit on a department&apos;s edit panel.</p>
                  ) : (
                     <div className="mt-3 flex flex-wrap gap-1.5">
                        {detail.departments.map((department) => (
                           <Link key={department.id} href="/admin/departments" className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 transition hover:bg-slate-200">{department.name} &middot; {department.staff}</Link>
                        ))}
                     </div>
                  )}
               </Card>
               <Card>
                  <h2 className="text-lg font-semibold text-ink">Shared with other units</h2>
                  {detail.shared.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500">Nobody is split across units right now.</p>
                  ) : (
                     <ul className="mt-3 space-y-2 text-sm">
                        {detail.shared.map((person) => (
                           <li key={person.id}>
                              <span className="font-medium text-ink">{person.fullName}</span>
                              <span className="block text-xs text-slate-500">{person.splits.map((s) => `${s.unitName} ${s.allocation}%`).join(" · ")}</span>
                           </li>
                        ))}
                     </ul>
                  )}
               </Card>
            </div>
         </div>
      </div>
   );
}
