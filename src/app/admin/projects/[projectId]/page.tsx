import DetailsToggle from "@/components/DetailsToggle";
import { employeeRole } from "@/lib/employeeRole";
import { releaseDateForDisplay } from "@/lib/resource/releaseDates";
import ProjectDepartmentsPicker from "@/components/ProjectDepartmentsPicker";
import { listProjectDepartmentOptions } from "@/lib/reporting/projectDepartments";

import { Fragment } from "react";
import Link from "next/link";
import { requireUser, hasCapability, isSuperAdmin } from "@/lib/auth";
import { getProjectById, PROJECT_STATUS_LABEL } from "@/lib/resourceProjects";
import { Stat, toneOf } from "@/components/UnitsBits";
import { evaluateProjectReadiness, MAX_TEAM_LEADS_PER_PROJECT } from "@/lib/projectLeadershipRules";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import { buttonClass } from "@/components/ui/buttonStyles";
import { createTeamAction, removeTeamLeadAction, setDevelopmentManagerAction, activateProjectAction, updateProjectReportingAction, updateProjectAction, setDepartmentHeadAction } from "../actions";
import {
   assignResourceAction,
   editAssignmentAction,
   scheduleReleaseAction,
   cancelReleaseAction,
   changeReleaseAction,
   moveResourceAction,
   changeTeamLeadAction,
   cancelTransferAction,
} from "./actions";
import { getProjectDepartmentHeads } from "@/lib/reporting/projectDepartments";
import NoAccess from "@/components/NoAccess";
import ProjectMemberRemoval from "@/components/ProjectMemberRemoval";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import TeamBoard, { type BoardCard, type BoardColumn } from "@/components/TeamBoard";
import { projectTimeline } from "@/lib/projectHealth";
import { countEffectiveAssignmentsByUser, listAssignablePeople, listMoveTargets } from "@/lib/project/adminProjectQueries";
import { ActionBox, InlinePicker, PersonCard } from "@/components/admin/ProjectPageBits";
import { listProjectManagers } from "@/lib/project/projectManagers";
import { projectMemberIds, projectLeadershipRelations } from "@/lib/projectMembershipCore";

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

const inputClass = "rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm";
const panelInput = "mt-1 w-full rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm font-normal text-ink";
const labelClass = "block text-xs font-medium text-slate-600";
const peopleGridClass = "grid min-w-[1160px] grid-cols-[minmax(200px,1.4fr)_minmax(130px,1fr)_minmax(160px,1.1fr)_64px_minmax(210px,1.25fr)_100px_160px] items-center gap-x-3 px-4 py-3";
const peopleTableHeader = (leadership = false) => <div className={`${peopleGridClass} bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500`}><span>Person</span><span>{leadership ? "Employee role" : "Team lead"}</span><span>{leadership ? "Head / reports to" : "Employee role"}</span><span className="text-right">Share</span><span>Assignment dates</span><span>Status</span><span className="text-right">Actions</span></div>;
const chipClass = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${on ? "bg-primary text-on-primary" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;

const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null);
const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function ProjectDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ projectId: string }>;
   searchParams: Promise<{ removed?: string; error?: string; saved?: string; assigned?: string; updated?: string; releaseScheduled?: string; releaseCancelled?: string; releaseChanged?: string; bulkReleased?: string; teamSaved?: string; moved?: string; tlChanged?: string; confirmAllocation?: string; confirmEdit?: string; confirmMove?: string; reconfirm?: string; confirmationToken?: string; leaveNote?: string; tab?: string; q?: string; show?: string; view?: string }>;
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
   const canManageDepartments = isSuperAdmin(user);

   const project = await getProjectById(pid);
   if (!project || !canView) return <NoAccess title="Page not found" message="This page doesn't exist, or you don't have access to it." />;
   const projectEndDate = project.expectedEndDate;

   const sp = await searchParams;
   const viewMode = sp.view === "team" ? "team" : "list";
   const departmentHeads = await getProjectDepartmentHeads(pid);
   const [allUsers, moveTargets, projectManagers, departmentOptions] = await Promise.all([
      canAssign || canEditProject || canManageTeams || canManageDepartments ? listAssignablePeople() : [],
      canMove ? listMoveTargets(pid) : [],
      canEditProject ? listProjectManagers() : [],
      canEditProject ? listProjectDepartmentOptions() : [],
   ]);

   const now = new Date();
   const isEnded = (a: { status: string; actualReleaseDate: Date | null }) => a.status === "RELEASED" || (a.actualReleaseDate !== null && a.actualReleaseDate.getTime() <= now.getTime());
   const orderedAssignments = [
      ...project.assignments.filter((a) => !isEnded(a)),
      ...project.assignments.filter((a) => isEnded(a)),
   ];
   const isUpcoming = (a: { status: string; startDate: Date; actualReleaseDate: Date | null }) => !isEnded(a) && a.startDate.getTime() > now.getTime();
   const show = ["current", "upcoming", "past"].includes(sp.show ?? "") ? (sp.show as "current" | "upcoming" | "past") : "all";
   const query = (sp.q ?? "").trim().toLowerCase();
   const visibleAssignments = orderedAssignments.filter((a) => {
      if (query && !a.user.fullName.toLowerCase().includes(query)) return false;
      if (show === "current") return !isEnded(a) && !isUpcoming(a);
      if (show === "upcoming") return isUpcoming(a);
      if (show === "past") return isEnded(a);
      return !isEnded(a);
   });
   const counts = {
      all: orderedAssignments.filter((a) => !isEnded(a)).length,
      current: orderedAssignments.filter((a) => !isEnded(a) && !isUpcoming(a)).length,
      upcoming: orderedAssignments.filter(isUpcoming).length,
      past: orderedAssignments.filter(isEnded).length,
   };
   const tabHref = () => `/admin/projects/${pid}?tab=leadership#project-role-settings`;
   const peopleHref = (o: { show?: string; view?: string; q?: string | null }) => {
      const params = new URLSearchParams();
      const sh = o.show ?? show;
      const vw = o.view ?? viewMode;
      const qq = o.q === undefined ? sp.q : o.q;
      if (sh !== "all") params.set("show", sh);
      if (vw !== "list") params.set("view", vw);
      if (qq) params.set("q", qq);
      const qs = params.toString();
      return qs ? `/admin/projects/${pid}?${qs}` : `/admin/projects/${pid}`;
   };
   const today = now.toISOString().slice(0, 10);
   const availablePeople = allUsers.filter(person => !project.assignments.some(a => a.userId === person.id && isAssignmentEffective(a, now)));
   const teamLeads = project.teams.filter((team) => team.teamLead);
   const readiness = evaluateProjectReadiness({
      developmentManagerUserId: project.developmentManager?.id ?? null,
      activeTeamLeadIds: teamLeads.map((team) => team.teamLead!.id),
   });

   const effectiveByUser = await countEffectiveAssignmentsByUser([...new Set(project.assignments.map((assignment) => assignment.userId))], now);

   const effectiveAssignments = project.assignments.filter((a) => a.allocationPercentage > 0 && isAssignmentEffective(a, now));
   const upcomingAssignments = project.assignments.filter((a) => a.allocationPercentage > 0 && isUpcoming(a) && isAssignmentEffective(a, a.startDate));
   const allocatedPeople = new Set(effectiveAssignments.map((a) => a.userId)).size;
   const upcomingPeople = new Set(upcomingAssignments.map((a) => a.userId)).size;
   const currentMembers = projectMemberIds(project, now);
   const bookedPeople = new Set([...currentMembers, ...upcomingAssignments.map((a) => a.userId)]).size;
   const averageAllocation = allocatedPeople === 0 ? 0 : Math.round(effectiveAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0) / allocatedPeople * 100) / 100;
   const allocatedFte = Math.round(effectiveAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0)) / 100;
   const roleLabel = (a: (typeof orderedAssignments)[number]) => employeeRole(a.user);
   const nextAssignmentDate = upcomingAssignments.length ? new Date(Math.min(...upcomingAssignments.map((a) => a.startDate.getTime()))) : null;
   const showActions = canScheduleRelease || canEditAssignment;
   const peopleWithLead = (leadId: number) => project.assignments.filter((a) => a.teamLeadUserId === leadId && !isEnded(a)).length;

   const { percent: timelinePercent, note: timelineNote } = projectTimeline(project.startDate, project.expectedEndDate, now);

   const isLeader = (a: (typeof orderedAssignments)[number]) => a.isLeadershipBooking || (!isEnded(a) && projectLeadershipRelations(project, a.userId).length > 0);
   const leadershipRows = visibleAssignments.filter(a => !isEnded(a) && isLeader(a));
   const resourceRows = visibleAssignments.filter(a => !isEnded(a) && !isLeader(a));
   const historyRows = visibleAssignments.filter(isEnded);
   const groups: { key: string; title: string | null; lead: string | null; rows: typeof orderedAssignments }[] =
      viewMode === "list" && resourceRows.length > 0 ? [{ key: "all", title: null, lead: null, rows: resourceRows }] : [];

   const boardRows = resourceRows.filter((a) => !isEnded(a));
   const toCard = (a: (typeof orderedAssignments)[number]): BoardCard => {
      const continues = a.successorAssignments[0] ?? null;
      const open = (a.status === "ACTIVE" || a.status === "RELEASE_SCHEDULED") && !continues;
      return {
         assignmentId: a.id,
         userId: a.userId,
         name: a.user.fullName,
         allocation: a.allocationPercentage,
         role: roleLabel(a),
         until: a.plannedReleaseDate ? (fmtDate(releaseDateForDisplay(a.plannedReleaseDate, projectEndDate)) ?? "Ongoing") : "Ongoing",
         shared: (effectiveByUser.get(a.userId) ?? 0) >= 2,
         future: isUpcoming(a),
         releasing: a.status === "RELEASE_SCHEDULED",
         continues: continues !== null,
         movable: open && !a.isLeadershipBooking,
         manageHref: showActions ? peopleHref({ view: "list", q: a.user.fullName, show: "all" }) : null,
         removable: !a.isLeadershipBooking && canScheduleRelease && !continues && isAssignmentEffective(a, now),
      };
   };
   const boardColumns: BoardColumn[] = viewMode === "team"
      ? [
         ...teamLeads.map((team) => ({
            key: `team-${team.id}`,
            title: team.name,
            leadUserId: team.teamLead!.id,
            leadName: team.teamLead!.fullName,
            cards: boardRows.filter((a) => a.teamLeadUserId === team.teamLead!.id).map(toCard),
         })),
         {
            key: "other",
            title: "Project roles and ungrouped resources",
            leadUserId: null,
            leadName: null,
            cards: boardRows.filter((a) => !teamLeads.some((team) => team.teamLead!.id === a.teamLeadUserId)).map(toCard),
         },
      ].filter((c) => c.leadUserId !== null || c.cards.length > 0)
      : [];

   const projectName = project.name;

   function renderRow(a: (typeof orderedAssignments)[number], showLead: boolean, leadership = false) {
      const displayedRole = roleLabel(a);
      const ended = isEnded(a);
      const isFuture = a.startDate.getTime() > now.getTime() && a.status !== "RELEASED";
      const isShared = (effectiveByUser.get(a.userId) ?? 0) >= 2;
      const continues = a.successorAssignments[0] ?? null;
      const open = (a.status === "ACTIVE" || a.status === "RELEASE_SCHEDULED") && !continues;
      const actionable = !a.isLeadershipBooking && showActions && a.status !== "RELEASED" && a.status !== "CANCELLED";
      const until = ended && a.actualReleaseDate ? `Left ${fmtDate(a.actualReleaseDate)}` : a.plannedReleaseDate ? fmtDate(releaseDateForDisplay(a.plannedReleaseDate, projectEndDate)) : "Ongoing";
      const line = (
         <>
            <div className="flex min-w-0 items-center gap-3">
               <Avatar name={a.user.fullName} size={28} />
               <div className="min-w-0">
                  <Link href={`/resources/${a.userId}`} className="block break-words font-medium text-ink hover:text-primary">{a.user.fullName}</Link>
                  {(isShared || isFuture) && <div className="mt-1 flex flex-wrap gap-1">{isShared && <Badge variant="warning">Shared</Badge>}{isFuture && <Badge variant="neutral">Future</Badge>}</div>}
               </div>
            </div>
            {leadership ? <>
               <span className="min-w-0 break-words text-sm text-slate-600" title={displayedRole}>{displayedRole}</span>
               <span className="min-w-0 break-words text-sm text-slate-500">{a.user.reportsTo ? <Link href={`/resources/${a.user.reportsTo.id}`} className="font-medium text-ink hover:text-primary">{a.user.reportsTo.fullName}</Link> : "Not set"}</span>
            </> : <>
               <span className="min-w-0 break-words text-sm text-slate-500">{showLead ? a.teamLead?.fullName ?? a.projectTeam?.name ?? "—" : "—"}</span>
               <span className="min-w-0 break-words text-sm text-slate-600" title={displayedRole}>{displayedRole}</span>
            </>}
            <span className="text-right text-sm font-semibold tabular-nums text-ink">{a.allocationPercentage}%</span>
            <span className="min-w-0 text-xs leading-5 text-slate-500">
               {fmtDate(a.startDate)} &rarr; {until}
               {continues && <span className="ml-1 text-xs text-primary">(continues)</span>}
            </span>
            <span className="min-w-0"><Badge variant={ASSIGNMENT_STATUS_VARIANT[a.status] ?? "neutral"}>{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge></span>
         </>
      );
      const rowClass = `min-w-[1160px] border-t border-slate-100 ${ended ? "text-slate-400" : ""}`;
      const lineClass = peopleGridClass;
      if (!actionable) {
         return (
            <div className={rowClass} data-testid="assignment-row" data-assignment-id={a.id} data-ended={ended ? "true" : "false"}>
               <div className={lineClass}>{line}{!ended && showActions && <Link href={`/resources/${a.userId}`} className={`${buttonClass({ variant: "secondary", size: "sm" })} justify-self-end whitespace-nowrap`}>Manage / remove</Link>}</div>
            </div>
         );
      }
      return (
         <details open={Boolean(query && a.user.fullName.toLowerCase().includes(query))} className={`group ${rowClass}`} data-testid="assignment-row" data-assignment-id={a.id} data-ended={ended ? "true" : "false"}>
            <summary className={`${lineClass} cursor-pointer list-none hover:bg-slate-50 [&::-webkit-details-marker]:hidden`}>
               {line}
               <span className={`${buttonClass({ variant: "secondary", size: "sm" })} justify-self-end whitespace-nowrap`}>
                  Manage / remove
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 transition-transform group-open:rotate-180"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.293l3.71-4.062a.75.75 0 111.08 1.04l-4.25 4.65a.75.75 0 01-1.08 0l-4.25-4.65a.75.75 0 01.02-1.06z" clipRule="evenodd" /></svg>
               </span>
            </summary>
            <div className="grid gap-3 bg-slate-50 px-4 pb-4 pt-3 md:grid-cols-2">
               {canScheduleRelease && !continues && <ProjectMemberRemoval assignmentId={a.id} projectId={pid} projectName={projectName} userName={a.user.fullName} upcoming={isFuture} scheduled={a.status === "RELEASE_SCHEDULED"} />}
               {a.status === "ACTIVE" && canScheduleRelease && (
                  <ActionBox title="Schedule release" hint="The first day this person is no longer on the project.">
                     <form action={scheduleReleaseAction} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={`${labelClass} flex-1`}>Release date<input type="date" name="plannedReleaseDate" max={isoDate(projectEndDate)} required defaultValue={today} className={panelInput} /></label>
                        <Button type="submit" variant="primary">Schedule release</Button>
                     </form>
                  </ActionBox>
               )}
               {continues && continues.status === "PLANNED" && canScheduleRelease && (
                  <ActionBox title="Scheduled change" hint="A move or team lead change is already scheduled for this person.">
                     <form action={cancelTransferAction}>
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <Button type="submit" variant="danger">Cancel scheduled change</Button>
                     </form>
                  </ActionBox>
               )}
               {a.status === "RELEASE_SCHEDULED" && canScheduleRelease && !continues && (
                  <ActionBox title="Release is scheduled" hint="Change the date, or cancel to keep them on the project.">
                     <form action={changeReleaseAction} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={`${labelClass} flex-1`}>New release date<input type="date" name="plannedReleaseDate" max={isoDate(projectEndDate)} defaultValue={isoDate(releaseDateForDisplay(a.plannedReleaseDate, projectEndDate))} required className={panelInput} /></label>
                        <Button type="submit" variant="primary">Change date</Button>
                     </form>
                     <form action={cancelReleaseAction} className="mt-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <Button type="submit" variant="danger">Cancel release</Button>
                     </form>
                  </ActionBox>
               )}
               {open && canMove && (
                  <ActionBox title="Move to another project" hint={`Now: ${projectName}, team lead ${a.teamLead?.fullName ?? "—"}, ${a.allocationPercentage}%.`}>
                     <form action={moveResourceAction} className="flex flex-col gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={labelClass}>Move to
                           <select name="target" required defaultValue="" className={panelInput}>
                              <option value="">Project / team lead</option>
                              {moveTargets.filter((t) => t.teams.length > 0 && t.developmentManagerUserId !== null).map((t) => (
                                 <optgroup key={t.id} label={t.name}>
                                    {t.teams.map((team) => <option key={team.teamLead!.id} value={`${t.id}:${team.teamLead!.id}`}>{t.name} — {team.teamLead!.fullName}</option>)}
                                 </optgroup>
                              ))}
                           </select>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                           <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                           <label className={labelClass}>Effective date<input name="effectiveDate" type="date" required defaultValue={today} className={panelInput} /></label>
                        </div>
                        <label className={labelClass}>New planned release (blank uses project end)<input name="plannedReleaseDate" type="date" className={panelInput} /></label>
                        <div><Button type="submit" variant="primary">Schedule move</Button></div>
                     </form>
                  </ActionBox>
               )}
               {open && canEditAssignment && teamLeads.length > 1 && (
                  <ActionBox title="Change team lead" hint="Keeps history of the previous team lead.">
                     <form action={changeTeamLeadAction} className="flex flex-col gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={labelClass}>New team lead
                           <select name="targetTeamLeadUserId" required defaultValue="" className={panelInput}>
                              <option value="">Select team lead</option>
                              {teamLeads.filter((team) => team.teamLead!.id !== a.teamLeadUserId).map((team) => <option key={team.id} value={team.teamLead!.id}>{team.teamLead!.fullName}</option>)}
                           </select>
                        </label>
                        <label className={labelClass}>Effective date<input name="effectiveDate" type="date" required defaultValue={today} className={panelInput} /></label>
                        <div><Button type="submit" variant="primary">Schedule change</Button></div>
                     </form>
                  </ActionBox>
               )}
               {canEditAssignment && (
                  <ActionBox title="Edit assignment" hint="Allocation, project role and notes.">
                     <form action={editAssignmentAction} className="flex flex-col gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <div className="grid grid-cols-2 gap-2">
                           <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                           <label className={labelClass}>Project role<input name="projectRole" defaultValue={a.projectRole ?? ""} className={panelInput} /></label>
                        </div>
                        <label className={labelClass}>Notes<textarea name="notes" defaultValue={a.notes ?? ""} rows={2} className={panelInput} /></label>
                        <div><Button type="submit" variant="primary">Save assignment</Button></div>
                     </form>
                  </ActionBox>
               )}
            </div>
         </details>
      );
   }

   return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
         <Link href="/admin/projects" className="text-sm font-medium text-sky-600 hover:text-sky-800">&larr; Back to projects</Link>

         {sp.error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sp.error}</div>}
         {sp.saved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Project saved.</div>}
         {sp.assigned && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Resource assigned.</div>}
         {sp.assigned && sp.leaveNote && <div role="status" data-testid="assignment-leave-note" className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Heads up: this person has approved leave during the assignment window ({sp.leaveNote.slice(0, 300)}). The assignment was created as requested; plan capacity accordingly.</div>}
         {sp.updated && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Assignment updated.</div>}
         {sp.removed && <div role="status" className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Assignment removed. History is kept and the person stays in the organisation.</div>}
         {sp.moved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Move scheduled. The current assignment ends and the new one starts on the effective date.</div>}
         {sp.tlChanged && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Team Lead change scheduled. History keeps the previous Team Lead.</div>}
         {sp.releaseScheduled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release scheduled.</div>}
         {sp.releaseCancelled && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release cancelled.</div>}
         {sp.releaseChanged && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Release date updated.</div>}
         {sp.bulkReleased && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Bulk release scheduled.</div>}
         {sp.teamSaved && <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Team Leads updated.</div>}
         <div className={`mt-4 flex flex-wrap items-start justify-between gap-3 rounded-3xl p-5 shadow-[var(--shadow-card)] ${toneOf(project.unit?.tone ?? "gray").tile}`}>
            <div>
               <h1 className={`text-3xl font-bold ${toneOf(project.unit?.tone ?? "gray").text}`}>{project.name}</h1>
               <p className="mt-1 text-sm text-slate-500">
                  <span className="font-mono">{project.projectCode}</span>
                  {project.clientName && <span> &middot; Client: {project.clientName}</span>}
               </p>
               <p className="mt-1 text-sm font-medium text-slate-600" data-testid="project-summary">
                  {timelineNote} &middot; {currentMembers.size} {currentMembers.size === 1 ? "person" : "people"} now, including leadership{upcomingPeople > 0 ? `, ${upcomingPeople} upcoming` : ""}
               </p>
               {project.description && <p className="mt-1 max-w-2xl text-sm text-slate-400">{project.description}</p>}
            </div>
            <div className="flex items-center gap-2">
               <Badge variant={STATUS_VARIANT[project.status] ?? "neutral"}>{PROJECT_STATUS_LABEL[project.status]}</Badge>
               {readiness.ready && project.status === "PLANNED" && canEditProject && (
                  <form action={activateProjectAction}>
                     <input type="hidden" name="projectId" value={pid} />
                     <Button type="submit" variant="primary">Activate project</Button>
                  </form>
               )}
            </div>
         </div>

         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="project-stats">
            <Stat label="People booked" value={bookedPeople}><p className="mt-1 text-xs text-slate-500">Distinct resources and project leaders, including upcoming assignments</p></Stat>
            <Stat label="Allocated resources" value={allocatedPeople}><p className="mt-1 text-xs text-slate-500">{allocatedFte} full-time equivalents · {averageAllocation}% average share per person</p></Stat>
            <Stat label="Upcoming people" value={upcomingPeople}><p className="mt-1 text-xs text-slate-500">{nextAssignmentDate ? `Next start: ${fmtDate(nextAssignmentDate)}` : "No future bookings"}</p></Stat>
            <Stat label="Heads" value={new Set(project.teams.map((team) => team.teamLead?.id).filter((id): id is number => typeof id === "number")).size} />
            <Stat label="Ends" value={<span className="text-lg">{fmtDate(project.expectedEndDate) ?? "Not set"}</span>} />
         </div>

         <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" data-testid="project-departments">
            <span className="text-slate-500">Departments:</span>
            {project.departments.length ? project.departments.map(row => <Badge key={row.departmentId} variant="neutral">{row.department.name}</Badge>) : <span className="text-slate-400">Not set — choose departments in Edit project details &amp; dates.</span>}
         </div>

         {allocatedPeople === 0 && upcomingPeople > 0 && <p className="mt-3 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">{upcomingPeople} {upcomingPeople === 1 ? "person is" : "people are"} booked for this project. Their assignments begin on {fmtDate(nextAssignmentDate)} or later, so today&apos;s allocation is 0. Project status and resource start dates are managed separately.</p>}

         {!readiness.ready && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
               <span><strong>Next step:</strong> add {readiness.missing.join(" and ")} before assigning people (one Development manager and 1&ndash;{MAX_TEAM_LEADS_PER_PROJECT} team leads).</span>
               <Link href={tabHref()} className={buttonClass({ variant: "secondary", size: "sm" })}>Edit project roles</Link>
            </div>
         )}

         {/* Dates */}
         <Card className="mt-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
               <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Start date</p>
                  <p className="text-sm font-semibold text-ink" data-testid="project-start">{fmtDate(project.startDate) ?? "Not set"}</p>
               </div>
               <div className="min-w-48 flex-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                     <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${timelinePercent}%` }} />
                  </div>
                  <p className="mt-1 text-center text-xs text-slate-500" data-testid="project-timeline-note">{timelineNote}</p>
               </div>
               <div className="text-right">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">End date</p>
                  <p className="text-sm font-semibold text-ink" data-testid="project-end">{fmtDate(project.expectedEndDate) ?? "Not set"}</p>
               </div>
               {canEditProject && (
                  <details className="basis-full">
                     <summary className={`${buttonClass({ variant: "secondary", size: "sm" })} cursor-pointer list-none`}>Edit project details &amp; dates</summary>
                     <form action={updateProjectAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                        <input type="hidden" name="projectId" value={pid} />
                        <input type="hidden" name="projectManagerUserId" value={project.projectManager?.id ?? ""} />
                        <input type="hidden" name="deliveryManagerUserId" value={project.deliveryManager?.id ?? ""} />
                        <input type="hidden" name="hopUserId" value={project.hop?.id ?? ""} />
                        <input type="hidden" name="actualEndDate" value={isoDate(project.actualEndDate)} />
                        <label className={labelClass}>Project name<input name="name" required defaultValue={project.name} className={panelInput} /></label>
                        <label className={labelClass}>Client<input name="clientName" defaultValue={project.clientName ?? ""} className={panelInput} /></label>
                        <label className={`${labelClass} sm:col-span-2`}>Description<input name="description" defaultValue={project.description ?? ""} className={panelInput} /></label>
                        <label className={labelClass}>Status
                           <select name="status" defaultValue={project.status} className={panelInput}>
                              {Object.entries(PROJECT_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                           </select>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                           <label className={labelClass}>Start date<input name="startDate" type="date" defaultValue={isoDate(project.startDate)} className={panelInput} /></label>
                           <label className={labelClass}>End date<input name="expectedEndDate" type="date" defaultValue={isoDate(project.expectedEndDate)} className={panelInput} /></label>
                        </div>
                        <ProjectDepartmentsPicker departments={departmentOptions} selectedIds={project.departments.map(row => row.departmentId)} />
                        <div className="sm:col-span-2"><Button type="submit" variant="primary">Save details</Button></div>
                     </form>
                  </details>
               )}
            </div>
         </Card>

         {/* Who is who */}
         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <PersonCard label="Development manager" name={project.developmentManager?.fullName ?? null} role={employeeRole(project.developmentManager)} testId="development-manager" />
            <PersonCard label="Project manager" name={project.projectManager?.fullName ?? null} role={employeeRole(project.projectManager)} />
            <PersonCard
               label={teamLeads.length > 1 ? "Heads" : "Head"}
               name={teamLeads.length === 0 ? null : teamLeads.map((team) => team.teamLead!.fullName).join(", ")}
               role={teamLeads.map(team => employeeRole(team.teamLead)).join(", ")}
               testId="team-leads-summary"
            />
            <Card className="flex items-center gap-3">
               <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{currentMembers.size}</span>
               <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">People on project</p>
                  <p className="text-sm font-semibold text-ink">{currentMembers.size} now <span className="font-normal text-slate-500">including leadership</span>{upcomingPeople > 0 && <span className="font-normal text-slate-500"> &middot; {upcomingPeople} upcoming</span>}</p>
               </div>
            </Card>
         </div>

         <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h2 className="text-lg font-semibold text-ink">All project people ({bookedPeople})</h2>
            <p className="text-xs text-slate-500">Resources are listed first, with project leadership directly below.</p>
         </div>



         <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3" data-testid="people-filters">
               <div className="flex flex-wrap items-center gap-2">
                  <form className="flex items-center gap-2" action={`/admin/projects/${pid}`}>
                     {show !== "all" && <input type="hidden" name="show" value={show} />}
                     {viewMode !== "list" && <input type="hidden" name="view" value={viewMode} />}
                     <input name="q" defaultValue={sp.q ?? ""} placeholder="Search by name" aria-label="Search people" className="w-44 rounded-xl border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
                  </form>
                  {([["all", "Everyone"], ["current", "Current"], ["upcoming", "Upcoming"], ["past", "History"]] as const).map(([key, label]) => (
                     <Link key={key} href={peopleHref({ show: key })} aria-pressed={show === key} className={chipClass(show === key)}>{label} ({counts[key]})</Link>
                  ))}
                  {(sp.q || show !== "all") && <Link href={peopleHref({ show: "all", q: null })} className="text-xs font-medium text-primary hover:underline">Clear</Link>}
               </div>
               <div className="flex items-center gap-1 rounded-full bg-slate-100 p-0.5" role="group" aria-label="Layout">
                  {([["team", "By team"], ["list", "Flat list"]] as const).map(([key, label]) => (
                     <Link key={key} href={peopleHref({ view: key })} aria-pressed={viewMode === key} className={`rounded-full px-3 py-1 text-xs font-medium transition ${viewMode === key ? "bg-surface text-ink shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{label}</Link>
                  ))}
               </div>
            </div>



            {show === "past" ? (
               <section className="mt-5" aria-labelledby="project-history-heading" data-testid="project-assignment-history">
                  <h3 id="project-history-heading" className="mb-3 text-base font-semibold text-ink">History ({historyRows.length})</h3>
                  <Card className="overflow-x-auto p-0!">
                     {peopleTableHeader()}
                     {historyRows.map(a => <Fragment key={a.id}>{renderRow(a, true)}</Fragment>)}
                     {historyRows.length === 0 && <p className="px-4 py-5 text-sm text-slate-400">No previous assignments match these filters.</p>}
                  </Card>
               </section>
            ) : <>
            <div className="mt-5 flex flex-wrap items-center gap-3">
               <h3 className="text-base font-semibold text-ink">Resources ({resourceRows.length})</h3>
               {canAssign && <DetailsToggle targetId="project-resource-assignment" primary>+ Assign someone</DetailsToggle>}
            </div>
            {canAssign && (
               <details id="project-resource-assignment" className="mt-3">
                  <summary className="hidden">Assign someone</summary>
                  <Card className="mt-3">
                     <p className="text-sm font-semibold text-ink">Assign someone to {project.name}</p>
                     <p className="mt-1 text-xs text-slate-400">Total allocation across overlapping projects cannot exceed 100%. A start date after today schedules a future assignment. The release date is the first day the person is no longer on the project.</p>
                     <p className="mt-2 text-sm text-slate-600">Select a person to share across projects. Their allocation is divided equally between all projects they are assigned to. <Link href="/resources" className="font-medium text-primary underline">Open allocation board</Link></p>
                     {!readiness.ready && (
                        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Add a development manager and a team lead first. <Link href={tabHref()} className="font-medium underline">Edit project roles</Link></p>
                     )}
                     <form action={assignResourceAction} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={labelClass}>Person
                           <select name="userId" required defaultValue="" className={panelInput}>
                              <option value="">{availablePeople.length ? "Select a person" : "Everyone is already on this project"}</option>
                              {availablePeople.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                           </select>
                        </label>
                        <label className={labelClass}>Team lead
                           <select name="teamLeadUserId" required defaultValue={teamLeads.length === 1 ? teamLeads[0].teamLead!.id : ""} className={panelInput}>
                              <option value="">Select team lead</option>
                              {teamLeads.map((team) => <option key={team.id} value={team.teamLead!.id}>{team.teamLead!.fullName}</option>)}
                           </select>
                        </label>
                        <label className={labelClass}>Project role (optional)<input name="projectRole" placeholder="e.g. Developer" className={panelInput} /></label>
                        <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                        <label className={labelClass}>Start date<input name="startDate" type="date" required defaultValue={today} className={panelInput} /></label>
                        <label className={labelClass}>Planned release (blank uses project end)<input name="plannedReleaseDate" max={isoDate(projectEndDate)} type="date" className={panelInput} /></label>
                        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" variant="primary" disabled={availablePeople.length === 0}>Assign</Button></div>
                     </form>
                  </Card>
               </details>
            )}

            {viewMode === "team" ? (
               <div className="mt-4 space-y-4">
                  {boardColumns.length > 0 ? (
                     <TeamBoard
                        projectId={pid}
                        columns={boardColumns}
                        today={today}
                        canMove={canEditAssignment}
                        changeAction={changeTeamLeadAction}
                     />
                  ) : (
                     <Card><p className="py-4 text-center text-sm text-slate-400">{teamLeads.length === 0 ? "Use Edit project roles to add a team lead, then assign people to them." : "No one matches. Try a different search or filter."}</p></Card>
                  )}

               </div>
            ) : (
               <div className="mt-3 space-y-4">
                  {groups.map((group) => (
                     <div key={group.key} data-testid="people-list"><Card className="overflow-x-auto p-0!">
                        {peopleTableHeader()}
                        {group.rows.map((a, index) => {
                           const ended = isEnded(a);
                           const firstPast = ended && (index === 0 || !isEnded(group.rows[index - 1]));
                           const firstCurrent = !ended && index === 0;
                           return (
                              <Fragment key={a.id}>
                                 {firstCurrent && <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500" data-testid="assignments-current-heading">Current &amp; upcoming ({group.rows.filter((r) => !isEnded(r)).length})</p>}
                                 {firstPast && <p className="border-y border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500" data-testid="assignments-past-heading">Previously assigned ({group.rows.filter((r) => isEnded(r)).length})</p>}
                                 {renderRow(a, true)}
                              </Fragment>
                           );
                        })}
                     </Card></div>
                  ))}
                  {groups.length === 0 && (
                     <Card><p className="py-4 text-center text-sm text-slate-400">{project.assignments.length === 0 ? "No one is on this project yet. Use \"+ Assign someone\" to add people." : "No one matches. Try a different search or filter."}</p></Card>
                  )}
               </div>
            )}
            <section className="mt-6" aria-labelledby="project-leadership-heading" data-testid="leadership-list">
               <div className="mb-3 flex flex-wrap items-center gap-3">
                  <h3 id="project-leadership-heading" className="text-base font-semibold text-ink">Leadership ({leadershipRows.length})</h3>
                  {(canEditProject || canManageTeams || canManageDepartments) && <DetailsToggle targetId="project-role-settings" initialOpen={sp.tab === "leadership"} primary>Update Leadership</DetailsToggle>}
               </div>
         {(canEditProject || canManageTeams || canManageDepartments) && <details id="project-role-settings" open={sp.tab === "leadership" || undefined} className="mt-4">
            <summary className="hidden">Update Leadership</summary>
            <div className="mt-3 space-y-4" data-testid="project-role-settings">
               <Card>
                  <div className="text-center">
                     <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Development manager</p>
                     <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                        {project.developmentManager ? (
                           <span className="flex items-center gap-2"><Avatar name={project.developmentManager.fullName} size={32} /><span className="font-semibold text-ink">{project.developmentManager.fullName}</span></span>
                        ) : (
                           <span className="text-sm text-slate-400">Not set yet</span>
                        )}
                        {canEditProject && (
                           <InlinePicker label={project.developmentManager ? "Change" : "Set development manager"}>
                              <form action={setDevelopmentManagerAction} className="flex flex-wrap items-end justify-center gap-2">
                                 <input type="hidden" name="projectId" value={pid} />
                                 <input type="hidden" name="returnTab" value="leadership" />
                                 <select name="developmentManagerUserId" required defaultValue={project.developmentManager?.id ?? ""} aria-label="Development manager" className={inputClass}>
                                    <option value="">Select a person</option>
                                    {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                 </select>
                                 <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                                 <Button type="submit" variant="primary">Save</Button>
                              </form>
                           </InlinePicker>
                        )}
                     </div>
                  </div>
                  <div className="mx-auto my-3 h-4 w-0.5 bg-slate-200" />
                  <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400">Heads ({teamLeads.length}/{MAX_TEAM_LEADS_PER_PROJECT})</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                     {teamLeads.map((team) => (
                        <div key={team.id} className="rounded-2xl border border-slate-200 p-3" data-testid="team-lead-row">
                           <div className="flex items-center gap-2">
                              <Avatar name={team.teamLead!.fullName} size={32} />
                              <div className="min-w-0">
                                 <p className="truncate font-semibold text-ink">{team.teamLead!.fullName}</p><p className="mt-1 text-xs font-medium text-slate-600">{employeeRole(team.teamLead)}</p>
                                 <p className="text-xs text-slate-500">{team.name} &middot; {peopleWithLead(team.teamLead!.id)} {peopleWithLead(team.teamLead!.id) === 1 ? "person" : "people"}</p>
                              </div>
                           </div>
                           {canManageTeams && (
                              <form action={removeTeamLeadAction} className="mt-3">
                                 <input type="hidden" name="projectId" value={pid} />
                                 <input type="hidden" name="teamId" value={team.id} />
                                 <input type="hidden" name="returnTab" value="leadership" />
                                 <ConfirmSubmitButton variant="secondary" size="sm" confirmMessage={`Remove ${team.teamLead!.fullName} as head? People still on their team must be moved to another lead first.`}>Remove</ConfirmSubmitButton>
                              </form>
                           )}
                        </div>
                     ))}
                     {canManageTeams && teamLeads.length < MAX_TEAM_LEADS_PER_PROJECT && (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 p-3 text-center">
                           <InlinePicker label="+ Add head" primary>
                              <form action={createTeamAction} className="flex flex-col items-stretch gap-2">
                                 <input type="hidden" name="projectId" value={pid} />
                                 <input type="hidden" name="returnTab" value="leadership" />
                                 <select name="teamLeadUserId" required defaultValue="" aria-label="Head" className={inputClass}>
                                    <option value="">Select a person</option>
                                    {allUsers.filter((u) => !teamLeads.some((team) => team.teamLead?.id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                 </select>
                                 <input name="name" required placeholder="Team name" aria-label="Team name" className={inputClass} />
                                 <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                                 <Button type="submit" variant="primary">Add head</Button>
                              </form>
                           </InlinePicker>
                           <p className="text-xs text-slate-400">Pick a person; their team is created.</p>
                        </div>
                     )}
                  </div>
                  {teamLeads.length === 0 && <p className="mt-3 text-center text-sm text-slate-400">No heads yet.</p>}
                  {teamLeads.length > 1 && <p className="mt-3 text-center text-xs text-slate-400">To change a resource’s head, use Manage / remove beside their name, or choose By team to drag their card.</p>}
               </Card>

               <Card>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Project management (PMO)</p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                     {([
                        { title: "Project manager", person: project.projectManager, field: "projectManagerUserId", other: { name: "hopUserId", value: project.hop?.id ?? "" } },
                        { title: "Delivery manager", person: project.deliveryManager, field: "deliveryManagerUserId", other: { name: "projectManagerUserId", value: project.projectManager?.id ?? "" } },
                        { title: "Head of program", person: project.hop, field: "hopUserId", other: { name: "projectManagerUserId", value: project.projectManager?.id ?? "" } },
                     ] as const).map((slot) => (
                        <div key={slot.title} className="flex flex-wrap items-center gap-3">
                           {slot.person ? <Avatar name={slot.person.fullName} size={32} /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-400">&ndash;</span>}
                           <div className="min-w-0 flex-1">
                              <p className="text-xs text-slate-500">{slot.title}</p>
                              <p className={`font-semibold ${slot.person ? "text-ink" : "text-slate-400"}`}>{slot.person?.fullName ?? "Not set"}</p>
                           </div>
                           {canEditProject && (
                              <InlinePicker label={slot.person ? "Change" : "Set"}>
                                 <form action={updateProjectReportingAction} className="flex flex-wrap items-end gap-2">
                                    <input type="hidden" name="projectId" value={pid} />
                                    <input type="hidden" name="returnTab" value="leadership" />
                                    <input type="hidden" name="leadershipRole" value={slot.field} />
                                    <input type="hidden" name={slot.other.name} value={slot.other.value} />
                                    <select name={slot.field} defaultValue={slot.person?.id ?? ""} aria-label={slot.title} className={inputClass}>
                                       <option value="">Not set</option>
                                       {(slot.field === "projectManagerUserId" ? projectManagers : allUsers).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                    </select>
                                    <div className="text-xs text-slate-500">Allocation is shared equally across projects.<input type="hidden" name="allocationPercentage" value="100" /></div>
                                    <Button type="submit" variant="primary">Save</Button>
                                 </form>
                              </InlinePicker>
                           )}
                        </div>
                     ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-400">Project leadership and their capacity are managed here. Department reporting relationships stay with the department.</p>
               </Card>

               <Card>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Department heads</p>
                  {departmentHeads.length === 0 ? (
                     <p className="mt-3 text-sm text-slate-400">The people on this project don&apos;t belong to a department yet.</p>
                  ) : (
                     <div className="mt-3 grid gap-4 sm:grid-cols-2" data-testid="department-heads">
                        {departmentHeads.map((department) => (
                           <div key={department.departmentId} className="flex flex-wrap items-center gap-3" data-testid="department-head-row">
                              {department.hodName ? <Avatar name={department.hodName} size={32} /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-400">&ndash;</span>}
                              <div className="min-w-0 flex-1">
                                 <p className="text-xs text-slate-500">{department.name} &middot; head{department.peopleOnProject > 0 ? ` · ${department.peopleOnProject} on this project` : ""}</p>
                                 <p className={`font-semibold ${department.hodName ? "text-ink" : "text-slate-400"}`}>{department.hodName ?? "Not set"}</p>
                              </div>
                              {canManageDepartments && (
                                 <InlinePicker label={department.hodName ? "Change" : "Set"}>
                                    <form action={setDepartmentHeadAction} className="flex flex-wrap items-end gap-2">
                                       <input type="hidden" name="projectId" value={pid} />
                                       <input type="hidden" name="returnTab" value="leadership" />
                                       <input type="hidden" name="departmentId" value={department.departmentId} />
                                       <select name="hodId" defaultValue={department.hodId ?? ""} aria-label={`${department.name} head`} className={inputClass}>
                                          <option value="">Not set</option>
                                          {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                       </select>
                                       <Button type="submit" variant="primary">Save</Button>
                                    </form>
                                 </InlinePicker>
                              )}
                           </div>
                        ))}
                     </div>
                  )}
                  <p className="mt-3 text-xs text-slate-400">The head belongs to the department, so a change here applies to every project that department works on.</p>
               </Card>
            </div>
         </details>}
               {canEditProject && !project.developmentManager && (
                  <div className="mb-3" data-testid="assign-development-manager">
                     <p className="mb-2 text-sm text-slate-500">No Development Manager assigned.</p>
                     <InlinePicker label="Assign development manager">
                        <form action={setDevelopmentManagerAction} className="flex flex-wrap items-end gap-2">
                           <input type="hidden" name="projectId" value={pid} />
                           <input type="hidden" name="allocationPercentage" value="100" />
                           <label className="text-sm text-slate-600">Development manager
                              <select name="developmentManagerUserId" required defaultValue="" className={inputClass}>
                                 <option value="">Select a person</option>
                                 {allUsers.map(person => <option key={person.id} value={person.id}>{person.fullName}</option>)}
                              </select>
                           </label>
                           <Button type="submit">Assign</Button>
                        </form>
                     </InlinePicker>
                  </div>
               )}
               <Card className="overflow-x-auto p-0!">
                  {peopleTableHeader(true)}
                  {leadershipRows.map(a => <Fragment key={a.id}>{renderRow(a, true, true)}</Fragment>)}
                  {leadershipRows.length === 0 && <p className="px-4 py-5 text-sm text-slate-400">No leadership assignments match these filters.</p>}
               </Card>
            </section>
            </>}
         </div>
      </div>
   );
}
