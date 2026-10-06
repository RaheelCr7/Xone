import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { getDepartmentDetail, toneForKind, KIND_LABEL } from "@/lib/departments";
import { getUnitOptions } from "@/lib/units";
import { deleteDepartmentAction, updateDepartmentAction } from "../actions";
import Avatar from "@/components/ui/Avatar";
import Card from "@/components/ui/Card";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import DepartmentSettings from "@/components/DepartmentSettings";
import { Stat, UnitIcon, toneOf } from "@/components/UnitsBits";

export default async function AdminDepartmentPage({ params, searchParams }: { params: Promise<{ departmentId: string }>; searchParams: Promise<{ error?: string }> }) {
   await requireCapability("canManageDepartments");
   const { departmentId } = await params;
   const { error } = await searchParams;
   const id = Number(departmentId);
   const [detail, units] = await Promise.all([Number.isInteger(id) ? getDepartmentDetail(id) : null, getUnitOptions()]);
   if (!detail) notFound();
   const tone = toneForKind(detail.kind);
   const style = toneOf(tone);

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <Link href="/admin/departments" className="text-sm font-medium text-sky-700 hover:text-sky-900">&larr; All departments</Link>

         <div className={`mt-3 flex flex-wrap items-center gap-4 rounded-3xl p-5 shadow-[var(--shadow-card)] ${style.tile} ${detail.active ? "" : "opacity-70"}`}>
            <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${style.chip}`}><UnitIcon tone={tone} className="h-7 w-7" /></span>
            <div className="min-w-0 flex-1">
               <h1 className={`text-2xl font-bold ${style.text}`}>{detail.name}</h1>
               <p className="text-sm text-slate-600">{detail.kind ? KIND_LABEL[detail.kind] : "Unclassified"}{detail.unitName ? ` · ${detail.unitName}` : ""}{detail.active ? "" : " · Inactive"}</p>
            </div>
         </div>

         {error && <div role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="department-stats">
            <Stat label="People" value={detail.staff} />
            <Stat label="Allocated" value={`${detail.allocatedPercent}%`} />
            <Stat label="Projects" value={detail.projects} />
            <Stat label="Head" value={<span className="text-lg">{detail.hod?.fullName ?? "Not set"}</span>} />
         </div>

         <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
               <Card>
                  <h2 className="mb-4 text-lg font-semibold text-ink">Settings</h2>
                  <DepartmentSettings
                     departmentId={detail.id}
                     hodId={detail.hod?.id ?? null}
                     kind={detail.kind}
                     active={detail.active}
                     unitId={detail.unitId}
                     candidates={detail.candidates}
                     units={units}
                     action={updateDepartmentAction}
                  />
               </Card>
               <Card>
                  <form action={deleteDepartmentAction}>
                     <input type="hidden" name="departmentId" value={detail.id} />
                     {detail.totalUsers > 0 ? (
                        <p className="text-sm text-slate-500">To delete this department, first move its {detail.totalUsers} {detail.totalUsers === 1 ? "person" : "people"} to another department.</p>
                     ) : (
                        <ConfirmSubmitButton variant="danger" confirmMessage={`Delete the department "${detail.name}"? This cannot be undone.`}>Delete department</ConfirmSubmitButton>
                     )}
                  </form>
               </Card>
            </div>

            <div className="space-y-4">
               <Card>
                  <h2 className="text-lg font-semibold text-ink">Team ({detail.staff})</h2>
                  {detail.members.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500">Nobody is in this department yet. Set it on a person&apos;s page.</p>
                  ) : (
                     <ul className="mt-3 divide-y divide-slate-100">
                        {detail.members.slice(0, 12).map((member) => (
                           <li key={member.id}>
                              <Link href={`/admin/users/${member.id}`} className="flex items-center gap-2.5 py-2 text-sm hover:text-primary">
                                 <Avatar name={member.fullName} size={28} />
                                 <span className="min-w-0 flex-1 truncate font-medium text-ink">{member.fullName}</span>
                                 <span className="truncate text-xs text-slate-500">{member.jobTitle ?? ""}</span>
                              </Link>
                           </li>
                        ))}
                     </ul>
                  )}
                  {detail.staff > 12 && <p className="mt-2 text-xs text-slate-500">and {detail.staff - 12} more. See all on <Link href="/admin/users" className="text-sky-700 hover:text-sky-900">People</Link>.</p>}
               </Card>
               <Card>
                  <h2 className="text-lg font-semibold text-ink">Projects</h2>
                  {detail.projectList.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-500">No active projects link this department yet.</p>
                  ) : (
                     <ul className="mt-3 divide-y divide-slate-100">
                        {detail.projectList.map((project) => (
                           <li key={project.id}>
                              <Link href={`/admin/projects/${project.id}`} className="flex items-center justify-between gap-3 py-2 text-sm font-medium text-sky-700 hover:text-sky-900">
                                 <span className="truncate">{project.name}</span>
                                 <span className="text-xs font-normal text-slate-500">{project.projectCode}</span>
                              </Link>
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
