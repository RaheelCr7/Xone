import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import CancelButton from "@/components/ui/CancelButton";
import { createResourceRequestAction } from "../actions";

export default async function NewRequestPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string; projectId?: string; teamId?: string }>;
}) {
   const user = await requireUser();
   const canCreate = hasCapability(user, "canCreateRequest");
   if (!canCreate) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const { error, projectId, teamId } = await searchParams;

   // Get teams led by this user
   const teamsLed = await prisma.projectTeam.findMany({
      where: { teamLeadUserId: user.id, active: true },
      include: { project: { select: { id: true, name: true, projectCode: true } } },
      orderBy: { project: { name: "asc" } },
   });

   const projects = await prisma.project.findMany({
      where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
      select: { id: true, name: true, projectCode: true },
      orderBy: { name: "asc" },
   });

   const roles = await prisma.role.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
   });

   return (
      <div className="mx-auto max-w-3xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">New resource request</h1>
         <p className="mt-1 text-sm text-slate-500">
            Request additional resources for one of your project teams.
         </p>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

         <Card className="mt-6">
            <form action={createResourceRequestAction} className="space-y-4">
               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Project *</span>
                     <select
                        name="projectId"
                        required
                        defaultValue={projectId ?? ""}
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">Select project</option>
                        {projects.map((p) => (
                           <option key={p.id} value={p.id}>{p.name} ({p.projectCode})</option>
                        ))}
                     </select>
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Team *</span>
                     <select
                        name="projectTeamId"
                        required
                        defaultValue={teamId ?? ""}
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">Select team</option>
                        {teamsLed.map((t) => (
                           <option key={t.id} value={t.id}>{t.project.name} — {t.name}</option>
                        ))}
                     </select>
                  </label>
               </div>

               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Required Staff Role *</span>
                     <select
                        name="requiredStaffRoleId"
                        required
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="">Select role</option>
                        {roles.map((r) => (
                           <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                     </select>
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Project Role</span>
                     <input
                        name="requestedProjectRole"
                        placeholder="e.g. Backend Developer"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
               </div>

               <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Number of Resources *</span>
                     <input
                        name="numberOfResources"
                        type="number"
                        min="1"
                        defaultValue={1}
                        required
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Allocation % *</span>
                     <input
                        name="allocationPercentage"
                        type="number"
                        min="1"
                        max="100"
                        defaultValue={100}
                        required
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Priority *</span>
                     <select
                        name="priority"
                        defaultValue="MEDIUM"
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                        <option value="CRITICAL">Critical</option>
                     </select>
                  </label>
               </div>

               <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Required From *</span>
                     <input
                        name="requiredFromDate"
                        type="date"
                        required
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
                  <label className="block">
                     <span className="text-sm font-medium text-slate-600">Required Until *</span>
                     <input
                        name="requiredUntilDate"
                        type="date"
                        required
                        className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                     />
                  </label>
               </div>

               <label className="block">
                  <span className="text-sm font-medium text-slate-600">Reason</span>
                  <textarea
                     name="reason"
                     rows={2}
                     placeholder="Why are these resources needed?"
                     className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
               </label>

               <label className="block">
                  <span className="text-sm font-medium text-slate-600">Comments</span>
                  <textarea
                     name="comments"
                     rows={2}
                     className="mt-1 block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
               </label>

               <div className="flex gap-3">
                  <Button type="submit">Submit request</Button>
                  <CancelButton />
               </div>
            </form>
         </Card>
      </div>
   );
}
