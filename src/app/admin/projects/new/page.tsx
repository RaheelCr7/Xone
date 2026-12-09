import ProjectDepartmentsPicker from "@/components/ProjectDepartmentsPicker";
import { listProjectDepartmentOptions } from "@/lib/reporting/projectDepartments";
import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
import { userRef } from "@/lib/selects";
import { requireCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import CancelButton from "@/components/ui/CancelButton";
import { createProjectAction } from "../actions";
import { listProjectManagers } from "@/lib/project/projectManagers";

export default async function NewProjectPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string }>;
}) {
   await requireCapability("canCreateProjects");
   const { error } = await searchParams;

   const [users, projectManagers, departments] = await Promise.all([withAutomaticRelations(prisma.user.findMany({
      where: { isActive: true },
      select: userRef,
      orderBy: { fullName: "asc" },
   })), listProjectManagers(), listProjectDepartmentOptions()]);

   return (
      <div className="mx-auto max-w-3xl px-6 py-8">
         <h1 className="text-3xl font-bold text-ink">New project</h1>
         <p className="mt-1 text-sm text-slate-500">Create a new client project.</p>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <Card className="mt-6">
            <form action={createProjectAction} className="space-y-4">
               <ProjectDepartmentsPicker departments={departments} />
               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Project code *</span>
                     <input
                        name="projectCode"
                        required
                        placeholder="ARTEA-2026"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Project name *</span>
                     <input
                        name="name"
                        required
                        placeholder="Artea Platform"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
               </div>

               <label className="block">
                  <span className="text-sm font-medium text-slate-600">Client name</span>
                  <input
                     name="clientName"
                     placeholder="Client organization"
                     className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
               </label>

               <label className="block">
                  <span className="text-sm font-medium text-slate-600">Description</span>
                  <textarea
                     name="description"
                     rows={3}
                     className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
               </label>

               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Project Manager</span>
                     <select
                        name="projectManagerUserId"
                        defaultValue=""
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">— Unassigned —</option>
                        {projectManagers.map((u) => (
                           <option key={u.id} value={u.id}>{u.fullName}</option>
                        ))}
                     </select>
                     <span className="mt-2 block text-xs text-slate-500">Allocation is shared equally across projects.</span>
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Delivery Manager</span>
                     <select
                        name="deliveryManagerUserId"
                        defaultValue=""
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">— Unassigned —</option>
                        {users.map((u) => (
                           <option key={u.id} value={u.id}>{u.fullName}</option>
                        ))}
                     </select>
                     <span className="mt-2 block text-xs text-slate-500">Allocation is shared equally across projects.</span>
                  </label>
               </div>

               <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-ink">Project leadership</p>
                  <p className="mt-1 text-xs text-slate-500">
                     A project needs exactly one Development Manager and 1&ndash;5 Team Leads to be Active. With less, it is created as Planned (setup).
                  </p>
                  <label className="mt-3 block">
                     <span className="text-sm font-medium text-slate-600">Development Manager</span>
                     <select
                        name="developmentManagerUserId"
                        defaultValue=""
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">— Choose later —</option>
                        {users.map((u) => (
                           <option key={u.id} value={u.id}>{u.fullName}</option>
                        ))}
                     </select>
                     <span className="mt-2 block text-xs text-slate-500">Allocation is shared equally across projects.</span>
                  </label>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                     {[1, 2, 3, 4, 5].map((slot) => (
                        <label key={slot} className="block">
                           <span className="text-xs font-medium text-slate-500">Team Lead {slot}{slot === 1 ? "" : " (optional)"}</span>
                           <select
                              name="teamLeadUserId"
                              defaultValue=""
                              className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                           >
                              <option value="">— None —</option>
                              {users.map((u) => (
                                 <option key={u.id} value={u.id}>{u.fullName}</option>
                              ))}
                           </select>
                           <span className="mt-2 block text-xs text-slate-500">Allocation is shared equally across projects.</span>
                        </label>
                     ))}
                  </div>
               </div>

               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Start date</span>
                     <input
                        name="startDate"
                        type="date"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Expected end date</span>
                     <input
                        name="expectedEndDate"
                        type="date"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
               </div>

                <div className="flex gap-3">
                   <Button type="submit">Create project</Button>
                   <CancelButton />
                </div>
            </form>
         </Card>
      </div>
   );
}
