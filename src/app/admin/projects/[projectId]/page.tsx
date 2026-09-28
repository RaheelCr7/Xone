import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readAllocationConfirmation } from "@/lib/allocationConfirmation";
import { getProjectById, PROJECT_STATUS_LABEL } from "@/lib/resourceProjects";
import { evaluateProjectReadiness, MAX_TEAM_LEADS_PER_PROJECT } from "@/lib/projectLeadershipRules";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import { createTeamAction, removeTeamLeadAction, setDevelopmentManagerAction, activateProjectAction, updateProjectReportingAction, addProjectDepartmentAction, removeProjectDepartmentAction } from "../actions";
import { listProjectDepartments } from "@/lib/reporting/projectDepartments";
import {
   assignResourceAction,
   editAssignmentAction,
   scheduleReleaseAction,
   cancelReleaseAction,
   changeReleaseAction,
   moveResourceAction,
   changeTeamLeadAction,
   confirmRevisionAction,
   cancelTransferAction,
} from "./actions";
import NoAccess from "@/components/NoAccess";

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   PLANNED: "neutral",
   ACTIVE: "success",
   ON_HOLD: "warning",
   COMPLETED: "neutral",
   CANCELLED: "danger",
};

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   RELEASE_SCHEDULED: "Release Scheduled",
   RELEASED: "Released",
   CANCELLED: "Cancelled",
};

const ASSIGNMENT_STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   PLANNED: "neutral",
   ACTIVE: "success",
   RELEASE_SCHEDULED: "warning",
   RELEASED: "neutral",
   CANCELLED: "danger",
};

const inputClass = "rounded-xl border border-slate-200 px-3 py-2 text-sm";

export default async function ProjectDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ projectId: string }>;
   searchParams: Promise<{ error?: string; saved?: string; assigned?: string; updated?: string; releaseScheduled?: string; releaseCancelled?: string; releaseChanged?: string; bulkReleased?: string; teamSaved?: string; moved?: string; tlChanged?: string; confirmAllocation?: string; confirmEdit?: string; confirmMove?: string; reconfirm?: string; confirmationToken?: string; leaveNote?: string }>;
}) {
   const user = await requireUser();
   const { projectId } = await params;
   const pid = Number(projectId);
   const canView = hasCapability(user, "canViewProjects");
   const canManageTeams = hasCapability(user, "canManageProjectTeams");
   const canEditProject = hasCapability(user, "canEditProjects");
   const canAssign = hasCapability(user, "canAssignResources");
   const canEditAssignment = hasCapability(user, "canEditAssignment");
   const canScheduleRelease = hasCapability(user, "canScheduleRelease");
   const canMove = canAssign && canScheduleRelease;

   const project = await getProjectById(pid);
   if (!project || !canView) return <NoAccess title="Page not found" message="This page doesn't exist, or you don't have access to it." />;

   const sp = await searchParams;
   const allocationConfirmation = sp.confirmAllocation ? readAllocationConfirmation(sp.confirmationToken) : null;
   const canConfirmAllocation = allocationConfirmation?.kind === "CREATE"
      && allocationConfirmation.actorId === user.id
      && allocationConfirmation.subjectId === pid;
   const confirmedIntent = canConfirmAllocation
      ? JSON.parse(allocationConfirmation.input) as { userId: number }
      : null;
   const editConfirmation = sp.confirmEdit ? readAllocationConfirmation(sp.confirmationToken) : null;
   const canConfirmEdit = canEditAssignment && editConfirmation?.kind === "UPDATE" && editConfirmation.actorId === user.id
      && project.assignments.some((assignment) => assignment.id === editConfirmation.subjectId);
   let editIntent: { assignmentId: number } | null = null;
   if (canConfirmEdit) {
      try {
         editIntent = JSON.parse(editConfirmation.input) as { assignmentId: number };
      } catch {
         editIntent = null;
      }
   }
   const moveConfirmation = sp.confirmMove ? readAllocationConfirmation(sp.confirmationToken) : null;
   const canConfirmMove = moveConfirmation?.kind === "MOVE" && moveConfirmation.actorId === user.id && (canMove || canEditAssignment)
      && project.assignments.some((assignment) => assignment.id === moveConfirmation.subjectId);

   const allUsers = canAssign || canEditProject || canManageTeams
      ? await prisma.user.findMany({
         where: { isActive: true, isSuspended: false },
         select: { id: true, fullName: true, role: { select: { name: true } } },
         orderBy: { fullName: "asc" },
      })
      : [];
   const [projectDepartments, allDepartments] = canEditProject
      ? await Promise.all([listProjectDepartments(pid), prisma.department.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })])
      : [await listProjectDepartments(pid), []];
   const availableDepartments = allDepartments.filter((d) => !projectDepartments.some((pd) => pd.departmentId === d.id));

   const moveTargets = canMove
      ? await prisma.project.findMany({
         where: { id: { not: pid }, status: { in: ["ACTIVE", "PLANNED"] } },
         select: { id: true, name: true, developmentManagerUserId: true, teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: { id: true, fullName: true } } } } },
         orderBy: { name: "asc" },
      })
      : [];

   const now = new Date();
   const teamLeads = project.teams.filter((team) => team.teamLead);
   const readiness = evaluateProjectReadiness({
      developmentManagerUserId: project.developmentManager?.id ?? null,
      activeTeamLeadIds: teamLeads.map((team) => team.teamLead!.id),
   });

   const resourceIds = [...new Set(project.assignments.map((assignment) => assignment.userId))];
   const orgAssignments = resourceIds.length === 0 ? [] : await prisma.projectResourceAssignment.findMany({ where: { userId: { in: resourceIds } } });
   const effectiveByUser = new Map<number, number>();
   for (const row of orgAssignments) {
      if (isAssignmentEffective(row, now)) effectiveByUser.set(row.userId, (effectiveByUser.get(row.userId) ?? 0) + 1);
   }

   const effectiveAssignments = project.assignments.filter((a) => isAssignmentEffective(a, now));
   const showActions = canScheduleRelease || canEditAssignment;

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <Link href="/admin/projects" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; Back to projects</Link>

         {sp.error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sp.error}</div>}
         {sp.saved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Project saved.</div>}
         {sp.assigned && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Resource assigned.</div>}
         {sp.assigned && sp.leaveNote && <div role="status" data-testid="assignment-leave-note" className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Heads up: this person has approved leave during the assignment window ({sp.leaveNote.slice(0, 300)}). The assignment was created as requested; plan capacity accordingly.</div>}
         {sp.updated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Assignment updated.</div>}
         {sp.moved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Move scheduled. The current assignment ends and the new one starts on the effective date.</div>}
         {sp.tlChanged && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Team Lead change scheduled. History keeps the previous Team Lead.</div>}
         {sp.releaseScheduled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release scheduled.</div>}
         {sp.releaseCancelled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release cancelled.</div>}
         {sp.releaseChanged && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release date updated.</div>}
         {sp.bulkReleased && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Bulk release scheduled.</div>}
         {sp.teamSaved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Team Leads updated.</div>}
         {canConfirmEdit && editIntent?.assignmentId === editConfirmation.subjectId && (
            <Card className="mt-4 border border-amber-200 bg-amber-50">
               <p className="text-sm font-semibold text-amber-900">
                  {sp.reconfirm === "1" ? "Allocation changed; reconfirm" : "Confirm assignment edit"}
               </p>
               <p className="mt-1 text-sm text-amber-800">
                  This edit would reach {editConfirmation.maximumAllocation}% total allocation. Review the new maximum before saving.
               </p>
               <form action={editAssignmentAction} className="mt-3">
                  <input type="hidden" name="assignmentId" value={editIntent.assignmentId} />
                  <input type="hidden" name="projectId" value={pid} />
                  <input type="hidden" name="confirmed" value="true" />
                  <input type="hidden" name="confirmationToken" value={sp.confirmationToken} />
                  <Button type="submit" variant="secondary">Confirm edit at {editConfirmation.maximumAllocation}%</Button>
               </form>
            </Card>
         )}
         {canConfirmMove && moveConfirmation && (
            <Card className="mt-4 border border-amber-200 bg-amber-50">
               <p className="text-sm font-semibold text-amber-900">
                  {sp.reconfirm === "1" ? "Allocation changed; reconfirm" : "Confirm over-allocation"}
               </p>
               <p className="mt-1 text-sm text-amber-800">
                  This change would reach {moveConfirmation.maximumAllocation}% total allocation for the resource. Confirm to schedule it anyway.
               </p>
               <form action={confirmRevisionAction} className="mt-3">
                  <input type="hidden" name="projectId" value={pid} />
                  <input type="hidden" name="confirmationToken" value={sp.confirmationToken} />
                  <Button type="submit" variant="secondary">Confirm at {moveConfirmation.maximumAllocation}%</Button>
               </form>
            </Card>
         )}

         <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">{project.name}</h1>
               <p className="mt-1 text-sm text-slate-500">
                  <span className="font-mono">{project.projectCode}</span>
                  {project.clientName && <span> &middot; {project.clientName}</span>}
                  {project.description && <span className="ml-2 text-slate-400">{project.description}</span>}
               </p>
            </div>
            <Badge variant={STATUS_VARIANT[project.status] ?? "neutral"}>
               {PROJECT_STATUS_LABEL[project.status]}
            </Badge>
         </div>

         {!readiness.ready && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
               <strong>Leadership incomplete.</strong> This project needs {readiness.missing.join(" and ")}. New resources can only be assigned once it has one Development Manager and 1&ndash;{MAX_TEAM_LEADS_PER_PROJECT} Team Leads.
            </div>
         )}
         {readiness.ready && project.status === "PLANNED" && canEditProject && (
            <form action={activateProjectAction} className="mt-4">
               <input type="hidden" name="projectId" value={pid} />
               <Button type="submit" variant="secondary">Activate project</Button>
            </form>
         )}

         {/* Overview Cards */}
         <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
            <Card>
               <p className="text-sm font-medium text-slate-500">Development Manager</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]" data-testid="development-manager">{project.developmentManager?.fullName ?? "—"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Project Manager</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{project.projectManager?.fullName ?? "—"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Delivery Manager</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{project.deliveryManager?.fullName ?? "—"}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Resources</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">{effectiveAssignments.length}</p>
            </Card>
            <Card>
               <p className="text-sm font-medium text-slate-500">Dates</p>
               <p className="mt-1 text-sm font-semibold text-[#16213e]">
                  {project.startDate ? project.startDate.toLocaleDateString() : "—"} &rarr; {project.expectedEndDate ? project.expectedEndDate.toLocaleDateString() : "—"}
               </p>
            </Card>
         </div>

         {/* Leadership */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Leadership</h2>
            {canEditProject && (
               <Card className="mt-3">
                  <p className="text-sm font-medium text-slate-600">Development Manager (exactly one)</p>
                  <form action={setDevelopmentManagerAction} className="mt-2 flex flex-wrap items-end gap-3">
                     <input type="hidden" name="projectId" value={pid} />
                     <select name="developmentManagerUserId" required defaultValue={project.developmentManager?.id ?? ""} aria-label="Development Manager" className={inputClass}>
                        <option value="">Select Development Manager</option>
                        {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                     </select>
                     <Button type="submit" variant="secondary">{project.developmentManager ? "Change" : "Set"}</Button>
                  </form>
               </Card>
            )}
            <Card className="mt-3 p-0">
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Team Lead ({teamLeads.length}/{MAX_TEAM_LEADS_PER_PROJECT})</th>
                        <th className="px-5 py-3">Team</th>
                        <th className="px-5 py-3 text-center">Resources</th>
                        {canManageTeams && <th className="px-5 py-3"></th>}
                     </tr>
                  </thead>
                  <tbody>
                     {teamLeads.map((team) => (
                        <tr key={team.id} className="border-b border-slate-50 last:border-0" data-testid="team-lead-row">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{team.teamLead?.fullName}</td>
                           <td className="px-5 py-3 text-slate-500">{team.name}</td>
                           <td className="px-5 py-3 text-center text-slate-500">{(team as unknown as { _count: { assignments: number } })._count?.assignments ?? 0}</td>
                           {canManageTeams && (
                              <td className="px-5 py-3">
                                 <form action={removeTeamLeadAction}>
                                    <input type="hidden" name="projectId" value={pid} />
                                    <input type="hidden" name="teamId" value={team.id} />
                                    <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Remove</Button>
                                 </form>
                              </td>
                           )}
                        </tr>
                     ))}
                     {teamLeads.length === 0 && (
                        <tr><td colSpan={canManageTeams ? 4 : 3} className="px-5 py-4 text-center text-sm text-slate-400">No Team Leads yet.</td></tr>
                     )}
                  </tbody>
               </table>
            </Card>
            {canManageTeams && teamLeads.length < MAX_TEAM_LEADS_PER_PROJECT && (
               <Card className="mt-3">
                  <p className="text-sm font-medium text-slate-600">Add Team Lead</p>
                  <form action={createTeamAction} className="mt-2 flex flex-wrap items-end gap-3">
                     <input type="hidden" name="projectId" value={pid} />
                     <label className="block">
                        <select name="teamLeadUserId" required defaultValue="" aria-label="Team Lead" className={inputClass}>
                           <option value="">Select Team Lead</option>
                           {allUsers.filter((u) => !teamLeads.some((team) => team.teamLead?.id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                        </select>
                     </label>
                     <label className="block">
                        <input name="name" required placeholder="Team name" className={inputClass} />
                     </label>
                     <Button type="submit" variant="secondary">Add</Button>
                  </form>
               </Card>
            )}
         </div>

         {/* PMO leadership */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">PMO Leadership</h2>
            <p className="mt-1 text-xs text-slate-400">Project Manager and Head of Program only apply to the PMO reporting chain (PC → PM → HOP → PMO HOD) — they never change Development or Shared-Function reporting.</p>
            {canEditProject ? (
               <Card className="mt-3">
                  <form action={updateProjectReportingAction} className="flex flex-wrap items-end gap-3">
                     <input type="hidden" name="projectId" value={pid} />
                     <label className="block text-xs text-slate-500">Project Manager
                        <select name="projectManagerUserId" defaultValue={project.projectManager?.id ?? ""} aria-label="Project Manager" className={inputClass}>
                           <option value="">Not set</option>
                           {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                        </select>
                     </label>
                     <label className="block text-xs text-slate-500">Head of Program
                        <select name="hopUserId" defaultValue={project.hop?.id ?? ""} aria-label="Head of Program" className={inputClass}>
                           <option value="">Not set</option>
                           {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                        </select>
                     </label>
                     <Button type="submit" variant="secondary">Save</Button>
                  </form>
               </Card>
            ) : (
               <Card className="mt-3">
                  <p className="text-sm text-slate-600">Project Manager: <strong>{project.projectManager?.fullName ?? "not set"}</strong> &middot; Head of Program: <strong>{project.hop?.fullName ?? "not set"}</strong></p>
               </Card>
            )}
         </div>

         {/* Participating departments */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Departments on this project</h2>
            <p className="mt-1 text-xs text-slate-400">Which departments are involved (Development, PMO, Shared Functions). Removing a department here never changes its HOD.</p>
            <Card className="mt-3 p-0">
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr><th className="px-5 py-3">Department</th><th className="px-5 py-3">Kind</th><th className="px-5 py-3">HOD</th>{canEditProject && <th className="px-5 py-3"></th>}</tr>
                  </thead>
                  <tbody>
                     {projectDepartments.map((department) => (
                        <tr key={department.departmentId} className="border-b border-slate-50 last:border-0">
                           <td className="px-5 py-3 font-medium text-[#16213e]">{department.name}</td>
                           <td className="px-5 py-3 text-slate-500">{department.kind ?? "Unclassified"}</td>
                           <td className="px-5 py-3 text-slate-500">{department.hodName ?? "not set"}</td>
                           {canEditProject && (
                              <td className="px-5 py-3">
                                 <form action={removeProjectDepartmentAction}>
                                    <input type="hidden" name="projectId" value={pid} />
                                    <input type="hidden" name="departmentId" value={department.departmentId} />
                                    <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Remove</Button>
                                 </form>
                              </td>
                           )}
                        </tr>
                     ))}
                     {projectDepartments.length === 0 && (
                        <tr><td colSpan={canEditProject ? 4 : 3} className="px-5 py-4 text-center text-sm text-slate-400">No departments associated with this project yet.</td></tr>
                     )}
                  </tbody>
               </table>
            </Card>
            {canEditProject && availableDepartments.length > 0 && (
               <Card className="mt-3">
                  <form action={addProjectDepartmentAction} className="flex flex-wrap items-end gap-3">
                     <input type="hidden" name="projectId" value={pid} />
                     <select name="departmentId" required defaultValue="" aria-label="Add department" className={inputClass}>
                        <option value="">Select department…</option>
                        {availableDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                     </select>
                     <Button type="submit" variant="secondary">Add department</Button>
                  </form>
               </Card>
            )}
         </div>

         {/* Resources */}
         <div className="mt-6">
            <h2 className="text-lg font-semibold text-[#16213e]">Resources</h2>

            {canAssign && (
               <Card className="mt-3">
                  <p className="text-sm font-medium text-slate-600">Assign resource</p>
                  <p className="mt-1 text-xs text-slate-400">A start date after today schedules a future assignment. The release date is the first day the resource is no longer on the project.</p>
                  {canConfirmAllocation && allocationConfirmation && (
                     <div className="mt-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        <strong>Warning:</strong> This would result in {allocationConfirmation.maximumAllocation}% total allocation for user {confirmedIntent?.userId}.
                        <form action={assignResourceAction} className="mt-2">
                           <input type="hidden" name="projectId" value={pid} />
                           <input type="hidden" name="confirmationToken" value={sp.confirmationToken} />
                           <input type="hidden" name="confirmed" value="true" />
                           <Button type="submit" variant="secondary">Confirm over-allocation</Button>
                        </form>
                     </div>
                  )}
                  <form action={assignResourceAction} className="mt-2 flex flex-wrap items-end gap-3">
                     <input type="hidden" name="projectId" value={pid} />
                     <label className="block">
                        <select name="userId" required defaultValue="" aria-label="Resource" className={inputClass}>
                           <option value="">Select resource</option>
                           {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                        </select>
                     </label>
                     <label className="block">
                        <select name="teamLeadUserId" required defaultValue="" aria-label="Team Lead" className={inputClass}>
                           <option value="">Team Lead</option>
                           {teamLeads.map((team) => <option key={team.id} value={team.teamLead!.id}>{team.teamLead!.fullName}</option>)}
                        </select>
                     </label>
                     <label className="block">
                        <input name="projectRole" placeholder="Project role" className={inputClass} />
                     </label>
                     <label className="block">
                        <input name="allocationPercentage" type="number" min="1" max="100" required placeholder="%" aria-label="Allocation %" className={`w-20 ${inputClass}`} />
                     </label>
                     <label className="block text-xs text-slate-600">
                        Start date
                        <input name="startDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={`mt-1 block ${inputClass}`} />
                     </label>
                     <label className="block text-xs text-slate-600">
                        Planned release (optional)
                        <input name="plannedReleaseDate" type="date" className={`mt-1 block ${inputClass}`} />
                     </label>
                     <Button type="submit" variant="secondary">Assign</Button>
                  </form>
               </Card>
            )}

            <Card className="mt-3 overflow-x-auto p-0">
               <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                     <tr>
                        <th className="px-5 py-3">Resource</th>
                        <th className="px-5 py-3">Team Lead</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3 text-center">Allocation</th>
                        <th className="px-5 py-3">Start</th>
                        <th className="px-5 py-3">Assigned until</th>
                        <th className="px-5 py-3">Status</th>
                        {showActions && <th className="px-5 py-3"></th>}
                     </tr>
                  </thead>
                  <tbody>
                     {project.assignments.map((a) => {
                        const isFuture = a.startDate.getTime() > now.getTime() && a.status !== "RELEASED";
                        const isShared = (effectiveByUser.get(a.userId) ?? 0) >= 2;
                        const continues = a.successorAssignments[0] ?? null;
                        const open = (a.status === "ACTIVE" || a.status === "RELEASE_SCHEDULED") && !continues;
                        return (
                           <tr key={a.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50" data-testid="assignment-row" data-assignment-id={a.id}>
                              <td className="px-5 py-3">
                                 <div className="flex items-center gap-2">
                                    <Avatar name={a.user.fullName} size={24} />
                                    <span className="font-medium text-[#16213e]">{a.user.fullName}</span>
                                    {isShared && <Badge variant="warning">Shared</Badge>}
                                    {isFuture && <Badge variant="neutral">Future</Badge>}
                                 </div>
                              </td>
                              <td className="px-5 py-3 text-slate-500">{a.teamLead?.fullName ?? a.projectTeam?.name ?? "—"}</td>
                              <td className="px-5 py-3 text-slate-500">{a.projectRole ?? "—"}</td>
                              <td className="px-5 py-3 text-center font-medium text-[#16213e]">{a.allocationPercentage}%</td>
                              <td className="px-5 py-3 text-slate-500">{a.startDate.toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-slate-500">
                                 {a.plannedReleaseDate ? a.plannedReleaseDate.toLocaleDateString() : "—"}
                                 {continues && <span className="ml-1 text-xs text-sky-600">(continues)</span>}
                              </td>
                              <td className="px-5 py-3">
                                 <Badge variant={ASSIGNMENT_STATUS_VARIANT[a.status] ?? "neutral"}>
                                    {ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}
                                 </Badge>
                              </td>
                              {showActions && (
                                 <td className="px-5 py-3">
                                    {a.status !== "RELEASED" && a.status !== "CANCELLED" && (
                                       <div className="flex flex-col gap-2">
                                          {a.status === "ACTIVE" && canScheduleRelease && (
                                             <form action={scheduleReleaseAction} className="flex gap-1">
                                                <input type="hidden" name="assignmentId" value={a.id} />
                                                <input type="hidden" name="projectId" value={pid} />
                                                <input type="date" name="plannedReleaseDate" required aria-label="Planned release date" className="rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                                <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Schedule release</Button>
                                             </form>
                                          )}
                                          {continues && continues.status === "PLANNED" && canScheduleRelease && (
                                             <form action={cancelTransferAction}>
                                                <input type="hidden" name="assignmentId" value={a.id} />
                                                <input type="hidden" name="projectId" value={pid} />
                                                <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Cancel scheduled change</Button>
                                             </form>
                                          )}
                                          {a.status === "RELEASE_SCHEDULED" && canScheduleRelease && !continues && (
                                             <>
                                                <form action={changeReleaseAction} className="flex gap-1">
                                                   <input type="hidden" name="assignmentId" value={a.id} />
                                                   <input type="hidden" name="projectId" value={pid} />
                                                   <input type="date" name="plannedReleaseDate" defaultValue={a.plannedReleaseDate?.toISOString().slice(0, 10)} required aria-label="New release date" className="rounded-lg border border-slate-200 px-2 py-1 text-xs" />
                                                   <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Change date</Button>
                                                </form>
                                                <form action={cancelReleaseAction}>
                                                   <input type="hidden" name="assignmentId" value={a.id} />
                                                   <input type="hidden" name="projectId" value={pid} />
                                                   <Button type="submit" variant="secondary" className="!px-2 !py-1 !text-xs">Cancel release</Button>
                                                </form>
                                             </>
                                          )}
                                          {open && canMove && (
                                             <details className="min-w-64 text-xs">
                                                <summary className="cursor-pointer font-medium text-sky-700">Move resource</summary>
                                                <form action={moveResourceAction} className="mt-2 flex flex-col gap-2">
                                                   <input type="hidden" name="assignmentId" value={a.id} />
                                                   <input type="hidden" name="projectId" value={pid} />
                                                   <p className="text-slate-500">Current: {project.name}, Team Lead {a.teamLead?.fullName ?? "—"}, {a.allocationPercentage}%</p>
                                                   <label>Move to
                                                      <select name="target" required defaultValue="" className="mt-1 w-full rounded border border-slate-200 px-2 py-1">
                                                         <option value="">Project / Team Lead</option>
                                                         {moveTargets.filter((t) => t.teams.length > 0 && t.developmentManagerUserId !== null).map((t) => (
                                                            <optgroup key={t.id} label={t.name}>
                                                               {t.teams.map((team) => <option key={team.teamLead!.id} value={`${t.id}:${team.teamLead!.id}`}>{t.name} — {team.teamLead!.fullName}</option>)}
                                                            </optgroup>
                                                         ))}
                                                      </select>
                                                   </label>
                                                   <label>Allocation % (blank keeps {a.allocationPercentage}%)<input name="allocationPercentage" type="number" min="1" max="100" className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <label>Effective date<input name="effectiveDate" type="date" required className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <label>New planned release (optional)<input name="plannedReleaseDate" type="date" className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <Button type="submit" variant="secondary">Schedule move</Button>
                                                </form>
                                             </details>
                                          )}
                                          {open && canEditAssignment && teamLeads.length > 1 && (
                                             <details className="min-w-64 text-xs">
                                                <summary className="cursor-pointer font-medium text-sky-700">Change Team Lead</summary>
                                                <form action={changeTeamLeadAction} className="mt-2 flex flex-col gap-2">
                                                   <input type="hidden" name="assignmentId" value={a.id} />
                                                   <input type="hidden" name="projectId" value={pid} />
                                                   <label>New Team Lead
                                                      <select name="targetTeamLeadUserId" required defaultValue="" className="mt-1 w-full rounded border border-slate-200 px-2 py-1">
                                                         <option value="">Select Team Lead</option>
                                                         {teamLeads.filter((team) => team.teamLead!.id !== a.teamLeadUserId).map((team) => <option key={team.id} value={team.teamLead!.id}>{team.teamLead!.fullName}</option>)}
                                                      </select>
                                                   </label>
                                                   <label>Effective date<input name="effectiveDate" type="date" required className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <Button type="submit" variant="secondary">Schedule change</Button>
                                                </form>
                                             </details>
                                          )}
                                          {canEditAssignment && (
                                             <details className="min-w-64 text-xs">
                                                <summary className="cursor-pointer font-medium text-sky-700">Edit assignment</summary>
                                                <form action={editAssignmentAction} className="mt-2 flex flex-col gap-2">
                                                   <input type="hidden" name="assignmentId" value={a.id} />
                                                   <input type="hidden" name="projectId" value={pid} />
                                                   <label>Allocation %<input name="allocationPercentage" type="number" min="1" max="100" required defaultValue={a.allocationPercentage} className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <label>Project role<input name="projectRole" defaultValue={a.projectRole ?? ""} className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <label>Notes<textarea name="notes" defaultValue={a.notes ?? ""} rows={2} className="mt-1 w-full rounded border border-slate-200 px-2 py-1" /></label>
                                                   <Button type="submit" variant="secondary">Save assignment</Button>
                                                </form>
                                             </details>
                                          )}
                                       </div>
                                    )}
                                 </td>
                              )}
                           </tr>
                        );
                     })}
                     {project.assignments.length === 0 && (
                        <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">No resources assigned yet.</td></tr>
                     )}
                  </tbody>
               </table>
            </Card>
         </div>
      </div>
   );
}
