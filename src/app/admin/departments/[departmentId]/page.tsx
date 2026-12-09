import { canOpenDepartment } from "@/lib/departmentVisibility";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isSuperAdmin, requireAnyCapability } from "@/lib/auth";
import { getDepartmentDetail, toneForKind, KIND_LABEL } from "@/lib/departments";
import { changeDepartmentHeadAction } from "../actions";
import SearchableSelect from "@/components/ui/SearchableSelect";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import DepartmentPeople from "@/components/DepartmentPeople";
import { Stat, UnitIcon, toneOf } from "@/components/UnitsBits";
import { PROJECT_STATUS_LABEL } from "@/lib/resourceProjects";
import { buttonClass } from "@/components/ui/buttonStyles";

export default async function AdminDepartmentPage({ params, searchParams }: { params: Promise<{ departmentId: string }>; searchParams: Promise<{ error?: string; headSaved?: string }> }) {
   const actor = await requireAnyCapability(["canViewDepartments", "canViewAllDepartments"]);
   const { departmentId } = await params;
   const { error, headSaved } = await searchParams;
   const id = Number(departmentId);
   if (!canOpenDepartment(actor, id)) notFound();
   const detail = Number.isInteger(id) ? await getDepartmentDetail(id) : null;
   if (!detail) notFound();
   const tone = toneForKind(detail.kind);
   const style = toneOf(tone);

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <Link href="/admin/departments" className="text-sm font-medium text-sky-700 hover:text-sky-900">&larr; All departments</Link>
         <div className={`mt-3 flex flex-wrap items-center gap-4 rounded-3xl p-5 shadow-[var(--shadow-card)] ${style.tile} ${detail.active ? "" : "opacity-70"}`}>
            <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${style.chip}`}><UnitIcon tone={tone} className="h-7 w-7" /></span>
            <div className="min-w-0 flex-1"><h1 className={`text-2xl font-bold ${style.text}`}>{detail.name}</h1><p className="text-sm text-slate-600">{detail.kind ? KIND_LABEL[detail.kind] : "Unclassified"}{detail.active ? "" : " · Inactive"}</p></div>
         </div>
         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {headSaved && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Head of department updated.</p>}
         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="department-stats">
            <Stat label="People" value={<Link href="#department-people" className="hover:text-primary">{detail.staff}</Link>} />
            <Stat label="Allocated" value={detail.allocatedPeople}><p className="mt-1 text-xs text-slate-500">{detail.allocatedPercent}% of the department</p></Stat>
            <Stat label="Free" value={detail.freePeople}><p className="mt-1 text-xs text-slate-500">No current project allocation</p></Stat>
            <Stat label="Projects" value={<Link href="#department-projects" className="hover:text-primary">{detail.projects}</Link>} />
            <Stat label="Head of department" value={<span className="text-lg">{detail.hod?.fullName ?? "Not set"}</span>}>
               {isSuperAdmin(actor) && <details className="mt-3 text-left" data-testid="change-department-head">
                  <summary className={`${buttonClass({ variant: "secondary", size: "sm" })} cursor-pointer list-none`} aria-label="Change head of department">{detail.hod ? "Change head" : "Set head"}</summary>
                  <form action={changeDepartmentHeadAction} className="mt-3 space-y-3">
                     <input type="hidden" name="departmentId" value={detail.id} />
                     <label className="block text-xs font-medium text-slate-600">Head of department</label>
                     <SearchableSelect name="hodId" defaultValue={detail.hod ? String(detail.hod.id) : ""} options={detail.candidates.map(person => ({ value: String(person.id), label: person.fullName }))} placeholder="Search people" emptyOptionLabel="Not set" />
                     <Button type="submit" size="sm">Save head</Button>
                  </form>
               </details>}
            </Stat>
         </div>

         <section id="department-projects" className="mt-5 scroll-mt-24" data-testid="department-projects">
            <Card>
               <h2 className="text-lg font-semibold text-ink">Projects ({detail.projects})</h2>
               <p className="mt-1 text-xs text-slate-500">Projects linked to this department or involving its people, including current and upcoming assignments and leadership.</p>
               {detail.projectList.length === 0 ? <p className="mt-4 text-sm text-slate-500">No current or upcoming projects are linked to this department or its people.</p> : <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                     <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="py-3 pr-4 font-medium">Project</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Project resources</th><th className="py-3 pl-4 text-right font-medium">Actions</th></tr></thead>
                     <tbody>{detail.projectList.map(project => <tr key={project.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4"><Link href={`/admin/projects/${project.id}`} className="font-semibold text-ink hover:text-primary">{project.name}</Link><p className="mt-0.5 font-mono text-xs text-slate-400">{project.projectCode}</p></td>
                        <td className="px-4 py-3"><Badge variant={project.status === "ACTIVE" ? "success" : "neutral"}>{PROJECT_STATUS_LABEL[project.status] ?? project.status}</Badge></td>
                        <td className="px-4 py-3"><Link href={`/admin/projects/${project.id}`} className="font-semibold text-ink hover:text-primary">{project.totalPeople} people</Link><p className="mt-0.5 text-xs text-slate-500">Including leadership · {project.departmentPeople} from this department</p></td>
                        <td className="py-3 pl-4 text-right"><Link href={`/admin/projects/${project.id}`} className={buttonClass({ variant: "secondary", size: "sm" })}>Open project</Link></td>
                     </tr>)}</tbody>
                  </table>
               </div>}
            </Card>
         </section>

         <section id="department-people" aria-labelledby="department-team-heading" className="mt-5 w-full scroll-mt-24"><Card><DepartmentPeople members={detail.members} /></Card></section>

      </div>
   );
}
