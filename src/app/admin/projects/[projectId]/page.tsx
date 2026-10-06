import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readAllocationConfirmation } from "@/lib/allocationConfirmation";
import { getProjectById, PROJECT_STATUS_LABEL } from "@/lib/resourceProjects";
import { getUnitOptions } from "@/lib/units";
import { Stat, toneOf } from "@/components/UnitsBits";
import { evaluateProjectReadiness, MAX_TEAM_LEADS_PER_PROJECT } from "@/lib/projectLeadershipRules";
import { isAssignmentEffective } from "@/lib/resourceAllocationMath";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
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
   confirmRevisionAction,
   cancelTransferAction,
} from "./actions";
import { getProjectDepartmentHeads } from "@/lib/reporting/projectDepartments";
import NoAccess from "@/components/NoAccess";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import TeamBoard, { type BoardCard, type BoardColumn } from "@/components/TeamBoard";
import { projectTimeline } from "@/lib/projectHealth";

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
const chipClass = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${on ? "bg-primary text-on-primary" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;

const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null);
const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

function PersonCard({ label, name, testId }: { label: string; name: string | null; testId?: string }) {
   return (
      <Card className="flex items-center gap-3">
         {name ? <Avatar name={name.split(", ")[0]} size={36} /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400">&ndash;</span>}
         <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
            <p className={`break-words text-sm leading-tight font-semibold ${name ? "text-ink" : "text-slate-400"}`} data-testid={testId} title={name ?? undefined}>{name ?? "Not set"}</p>
         </div>
      </Card>
   );
}

function InlinePicker({ label, primary = false, children }: { label: string; primary?: boolean; children: ReactNode }) {
   return (
      <details className="group inline-block text-left">
         <summary className={`${buttonClass({ variant: primary ? "primary" : "secondary", size: "sm" })} cursor-pointer list-none`}>{label}</summary>
         <div className="mt-2 rounded-2xl border border-slate-200 bg-surface p-3 shadow-[var(--shadow-card)]">{children}</div>
      </details>
   );
}

function ActionBox({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
   return (
      <div className="rounded-xl border border-slate-200 bg-surface p-3">
         <p className="text-sm font-semibold text-ink">{title}</p>
         {hint && <p className="mb-2 text-xs text-slate-400">{hint}</p>}
         {children}
      </div>
   );
}

export default async function ProjectDetailPage({
   params,
   searchParams,
}: {
   params: Promise<{ projectId: string }>;
   searchParams: Promise<{ error?: string; saved?: string; assigned?: string; updated?: string; releaseScheduled?: string; releaseCancelled?: string; releaseChanged?: string; bulkReleased?: string; teamSaved?: string; moved?: string; tlChanged?: string; confirmAllocation?: string; confirmEdit?: string; confirmMove?: string; reconfirm?: string; confirmationToken?: string; leaveNote?: string; tab?: string; q?: string; show?: string; view?: string }>;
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
   const canManageDepartments = hasCapability(user, "canManageDepartments");

   const project = await getProjectById(pid);
   const unitOptions = await getUnitOptions();
   if (!project || !canView) return <NoAccess title="Page not found" message="This page doesn't exist, or you don't have access to it." />;

   const sp = await searchParams;
   const tab = sp.tab === "leadership" ? "leadership" : "people";
   const viewMode = sp.view === "list" ? "list" : "team";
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

   const departmentHeads = tab === "leadership" ? await getProjectDepartmentHeads(pid) : [];
   const allUsers = canAssign || canEditProject || canManageTeams || canManageDepartments
      ? await prisma.user.findMany({
         where: { isActive: true, isSuspended: false },
         select: { id: true, fullName: true, role: { select: { name: true } } },
         orderBy: { fullName: "asc" },
      })
      : [];
   const moveTargets = canMove
      ? await prisma.project.findMany({
         where: { id: { not: pid }, status: { in: ["ACTIVE", "PLANNED"] } },
         select: { id: true, name: true, developmentManagerUserId: true, teams: { where: { active: true, teamLeadUserId: { not: null } }, select: { teamLead: { select: { id: true, fullName: true } } } } },
         orderBy: { name: "asc" },
      })
      : [];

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
      return true;
   });
   const counts = {
      all: orderedAssignments.length,
      current: orderedAssignments.filter((a) => !isEnded(a) && !isUpcoming(a)).length,
      upcoming: orderedAssignments.filter(isUpcoming).length,
      past: orderedAssignments.filter(isEnded).length,
   };
   const tabHref = (t: string) => (t === "people" ? `/admin/projects/${pid}` : `/admin/projects/${pid}?tab=${t}`);
   const peopleHref = (o: { show?: string; view?: string; q?: string | null }) => {
      const params = new URLSearchParams();
      const sh = o.show ?? show;
      const vw = o.view ?? viewMode;
      const qq = o.q === undefined ? sp.q : o.q;
      if (sh !== "all") params.set("show", sh);
      if (vw !== "team") params.set("view", vw);
      if (qq) params.set("q", qq);
      const qs = params.toString();
      return qs ? `/admin/projects/${pid}?${qs}` : `/admin/projects/${pid}`;
   };
   const today = now.toISOString().slice(0, 10);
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
   const peopleWithLead = (leadId: number) => project.assignments.filter((a) => a.teamLeadUserId === leadId && !isEnded(a)).length;

   const { percent: timelinePercent, note: timelineNote } = projectTimeline(project.startDate, project.expectedEndDate, now);

   const groups: { key: string; title: string | null; lead: string | null; rows: typeof orderedAssignments }[] =
      viewMode === "list" && visibleAssignments.length > 0 ? [{ key: "all", title: null, lead: null, rows: visibleAssignments }] : [];

   const boardRows = visibleAssignments.filter((a) => !isEnded(a));
   const pastRows = visibleAssignments.filter((a) => isEnded(a));
   const toCard = (a: (typeof orderedAssignments)[number]): BoardCard => {
      const continues = a.successorAssignments[0] ?? null;
      const open = (a.status === "ACTIVE" || a.status === "RELEASE_SCHEDULED") && !continues;
      return {
         assignmentId: a.id,
         userId: a.userId,
         name: a.user.fullName,
         allocation: a.allocationPercentage,
         role: a.projectRole,
         until: a.plannedReleaseDate ? (fmtDate(a.plannedReleaseDate) ?? "Ongoing") : "Ongoing",
         shared: (effectiveByUser.get(a.userId) ?? 0) >= 2,
         future: isUpcoming(a),
         releasing: a.status === "RELEASE_SCHEDULED",
         continues: continues !== null,
         movable: open,
         manageHref: showActions ? peopleHref({ view: "list", q: a.user.fullName, show: "all" }) : null,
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
            title: "Not under a current team lead",
            leadUserId: null,
            leadName: null,
            cards: boardRows.filter((a) => !teamLeads.some((team) => team.teamLead!.id === a.teamLeadUserId)).map(toCard),
         },
      ].filter((c) => c.leadUserId !== null || c.cards.length > 0)
      : [];

   const projectName = project.name;

   function renderRow(a: (typeof orderedAssignments)[number], showLead: boolean) {
      const ended = isEnded(a);
      const isFuture = a.startDate.getTime() > now.getTime() && a.status !== "RELEASED";
      const isShared = (effectiveByUser.get(a.userId) ?? 0) >= 2;
      const continues = a.successorAssignments[0] ?? null;
      const open = (a.status === "ACTIVE" || a.status === "RELEASE_SCHEDULED") && !continues;
      const actionable = showActions && a.status !== "RELEASED" && a.status !== "CANCELLED";
      const until = ended && a.actualReleaseDate ? `Left ${fmtDate(a.actualReleaseDate)}` : a.plannedReleaseDate ? fmtDate(a.plannedReleaseDate) : "Ongoing";
      const line = (
         <>
            <div className="flex min-w-44 flex-1 items-center gap-2">
               <Avatar name={a.user.fullName} size={28} />
               <Link href={`/resources/${a.userId}`} className="font-medium text-ink hover:text-primary">{a.user.fullName}</Link>
               {isShared && <Badge variant="warning">Shared</Badge>}
               {isFuture && <Badge variant="neutral">Future</Badge>}
            </div>
            {showLead && <span className="w-36 truncate text-sm text-slate-500">{a.teamLead?.fullName ?? a.projectTeam?.name ?? "—"}</span>}
            <span className="w-32 truncate text-sm text-slate-500">{a.projectRole ?? "—"}</span>
            <span className="w-14 text-right text-sm font-semibold text-ink">{a.allocationPercentage}%</span>
            <span className="w-52 text-sm text-slate-500">
               {fmtDate(a.startDate)} &rarr; {until}
               {continues && <span className="ml-1 text-xs text-primary">(continues)</span>}
            </span>
            <Badge variant={ASSIGNMENT_STATUS_VARIANT[a.status] ?? "neutral"}>{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge>
         </>
      );
      const rowClass = `border-t border-slate-100 ${ended ? "text-slate-400" : ""}`;
      const lineClass = "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3";
      if (!actionable) {
         return (
            <div className={rowClass} data-testid="assignment-row" data-assignment-id={a.id} data-ended={ended ? "true" : "false"}>
               <div className={lineClass}>{line}</div>
            </div>
         );
      }
      return (
         <details className={`group ${rowClass}`} data-testid="assignment-row" data-assignment-id={a.id} data-ended={ended ? "true" : "false"}>
            <summary className={`${lineClass} cursor-pointer list-none hover:bg-slate-50`}>
               {line}
               <span className={`${buttonClass({ variant: "secondary", size: "sm" })} ml-auto`}>
                  Manage
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 transition-transform group-open:rotate-180"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.293l3.71-4.062a.75.75 0 111.08 1.04l-4.25 4.65a.75.75 0 01-1.08 0l-4.25-4.65a.75.75 0 01.02-1.06z" clipRule="evenodd" /></svg>
               </span>
            </summary>
            <div className="grid gap-3 bg-slate-50 px-4 pb-4 pt-3 md:grid-cols-2">
               {a.status === "ACTIVE" && canScheduleRelease && (
                  <ActionBox title="Schedule release" hint="The first day this person is no longer on the project.">
                     <form action={scheduleReleaseAction} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="assignmentId" value={a.id} />
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={`${labelClass} flex-1`}>Release date<input type="date" name="plannedReleaseDate" required defaultValue={today} className={panelInput} /></label>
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
                        <label className={`${labelClass} flex-1`}>New release date<input type="date" name="plannedReleaseDate" defaultValue={isoDate(a.plannedReleaseDate)} required className={panelInput} /></label>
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
                           <label className={labelClass}>Allocation % on the new project (blank moves all {a.allocationPercentage}%; less keeps the rest here)<input name="allocationPercentage" type="number" min="1" max="100" className={panelInput} /></label>
                           <label className={labelClass}>Effective date<input name="effectiveDate" type="date" required defaultValue={today} className={panelInput} /></label>
                        </div>
                        <label className={labelClass}>New planned release (optional)<input name="plannedReleaseDate" type="date" className={panelInput} /></label>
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
                           <label className={labelClass}>Allocation %<input name="allocationPercentage" type="number" min="1" max="100" required defaultValue={a.allocationPercentage} className={panelInput} /></label>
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

         <div className={`mt-4 flex flex-wrap items-start justify-between gap-3 rounded-3xl p-5 shadow-[var(--shadow-card)] ${toneOf(project.unit?.tone ?? "gray").tile}`}>
            <div>
               <h1 className={`text-3xl font-bold ${toneOf(project.unit?.tone ?? "gray").text}`}>{project.name}</h1>
               <p className="mt-1 text-sm text-slate-500">
                  <span className="font-mono">{project.projectCode}</span>
                  {project.clientName && <span> &middot; Client: {project.clientName}</span>}
                  {project.unit && <span> &middot; {project.unit.name}</span>}
               </p>
               <p className="mt-1 text-sm font-medium text-slate-600" data-testid="project-summary">
                  {timelineNote} &middot; {effectiveAssignments.length} {effectiveAssignments.length === 1 ? "person" : "people"} now{counts.upcoming > 0 ? `, ${counts.upcoming} upcoming` : ""}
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

         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="project-stats">
            <Stat label="People" value={effectiveAssignments.length} />
            <Stat label="Allocated" value={`${effectiveAssignments.length === 0 ? 0 : Math.round(effectiveAssignments.reduce((sum, a) => sum + a.allocationPercentage, 0) / effectiveAssignments.length)}%`} />
            <Stat label="Team leads" value={new Set(project.teams.map((team) => team.teamLead?.id).filter((id): id is number => typeof id === "number")).size} />
            <Stat label="Ends" value={<span className="text-lg">{fmtDate(project.expectedEndDate) ?? "Not set"}</span>} />
         </div>

         {!readiness.ready && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
               <span><strong>Next step:</strong> add {readiness.missing.join(" and ")} before assigning people (one Development manager and 1&ndash;{MAX_TEAM_LEADS_PER_PROJECT} team leads).</span>
               <Link href={tabHref("leadership")} className={buttonClass({ variant: "secondary", size: "sm" })}>Go to Leadership</Link>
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
                        <label className={labelClass}>Unit
                           <select name="unitId" defaultValue={project.unitId ?? ""} className={panelInput}>
                              <option value="">No unit</option>
                              {unitOptions.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                           </select>
                        </label>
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
                        <div className="sm:col-span-2"><Button type="submit" variant="primary">Save details</Button></div>
                     </form>
                  </details>
               )}
            </div>
         </Card>

         {/* Who is who */}
         <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <PersonCard label="Development manager" name={project.developmentManager?.fullName ?? null} testId="development-manager" />
            <PersonCard label="Project manager" name={project.projectManager?.fullName ?? null} />
            <PersonCard
               label={teamLeads.length > 1 ? "Team leads" : "Team lead"}
               name={teamLeads.length === 0 ? null : teamLeads.map((team) => team.teamLead!.fullName).join(", ")}
               testId="team-leads-summary"
            />
            <Card className="flex items-center gap-3">
               <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{effectiveAssignments.length}</span>
               <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">People on project</p>
                  <p className="text-sm font-semibold text-ink">{effectiveAssignments.length} now{counts.upcoming > 0 && <span className="font-normal text-slate-500"> &middot; {counts.upcoming} upcoming</span>}</p>
               </div>
            </Card>
         </div>

         <div role="tablist" aria-label="Project sections" className="mt-6 flex gap-1 border-b border-slate-200" data-testid="project-tabs">
            {[{ key: "people", label: `People (${counts.current + counts.upcoming})` }, { key: "leadership", label: "Leadership" }].map((t) => (
               <Link key={t.key} role="tab" aria-selected={tab === t.key} href={tabHref(t.key)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${tab === t.key ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{t.label}</Link>
            ))}
         </div>

         {tab === "leadership" && (
            <div className="mt-6 space-y-4" data-testid="leadership-tab">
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
                                 <Button type="submit" variant="primary">Save</Button>
                              </form>
                           </InlinePicker>
                        )}
                     </div>
                  </div>
                  <div className="mx-auto my-3 h-4 w-0.5 bg-slate-200" />
                  <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400">Team leads ({teamLeads.length}/{MAX_TEAM_LEADS_PER_PROJECT})</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                     {teamLeads.map((team) => (
                        <div key={team.id} className="rounded-2xl border border-slate-200 p-3" data-testid="team-lead-row">
                           <div className="flex items-center gap-2">
                              <Avatar name={team.teamLead!.fullName} size={32} />
                              <div className="min-w-0">
                                 <p className="truncate font-semibold text-ink">{team.teamLead!.fullName}</p>
                                 <p className="text-xs text-slate-500">{team.name} &middot; {peopleWithLead(team.teamLead!.id)} {peopleWithLead(team.teamLead!.id) === 1 ? "person" : "people"}</p>
                              </div>
                           </div>
                           {canManageTeams && (
                              <form action={removeTeamLeadAction} className="mt-3">
                                 <input type="hidden" name="projectId" value={pid} />
                                 <input type="hidden" name="teamId" value={team.id} />
                                 <input type="hidden" name="returnTab" value="leadership" />
                                 <ConfirmSubmitButton variant="secondary" size="sm" confirmMessage={`Remove ${team.teamLead!.fullName} as team lead? People still on their team must be moved to another lead first.`}>Remove</ConfirmSubmitButton>
                              </form>
                           )}
                        </div>
                     ))}
                     {canManageTeams && teamLeads.length < MAX_TEAM_LEADS_PER_PROJECT && (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 p-3 text-center">
                           <InlinePicker label="+ Add team lead" primary>
                              <form action={createTeamAction} className="flex flex-col items-stretch gap-2">
                                 <input type="hidden" name="projectId" value={pid} />
                                 <input type="hidden" name="returnTab" value="leadership" />
                                 <select name="teamLeadUserId" required defaultValue="" aria-label="Team lead" className={inputClass}>
                                    <option value="">Select a person</option>
                                    {allUsers.filter((u) => !teamLeads.some((team) => team.teamLead?.id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                                 </select>
                                 <input name="name" required placeholder="Team name" aria-label="Team name" className={inputClass} />
                                 <Button type="submit" variant="primary">Add team lead</Button>
                              </form>
                           </InlinePicker>
                           <p className="text-xs text-slate-400">Pick a person; their team is created.</p>
                        </div>
                     )}
                  </div>
                  {teamLeads.length === 0 && <p className="mt-3 text-center text-sm text-slate-400">No team leads yet.</p>}
                  {teamLeads.length > 1 && <p className="mt-3 text-center text-xs text-slate-400">To move someone to a different team lead, drag their card to that team lead on the People tab.</p>}
               </Card>

               <Card>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Project management (PMO)</p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                     {([
                        { title: "Project manager", person: project.projectManager, field: "projectManagerUserId", other: { name: "hopUserId", value: project.hop?.id ?? "" } },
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
                                    <input type="hidden" name={slot.other.name} value={slot.other.value} />
                                    <select name={slot.field} defaultValue={slot.person?.id ?? ""} aria-label={slot.title} className={inputClass}>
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
                  <p className="mt-3 text-xs text-slate-400">These two only apply to the PMO reporting chain. They never change Development or Shared-Function reporting.</p>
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
         )}

         {tab === "people" && (
         <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3" data-testid="people-filters">
               <div className="flex flex-wrap items-center gap-2">
                  <form className="flex items-center gap-2" action={`/admin/projects/${pid}`}>
                     {show !== "all" && <input type="hidden" name="show" value={show} />}
                     {viewMode !== "team" && <input type="hidden" name="view" value={viewMode} />}
                     <input name="q" defaultValue={sp.q ?? ""} placeholder="Search by name" aria-label="Search people" className="w-44 rounded-xl border border-slate-200 bg-surface px-3 py-1.5 text-sm" />
                  </form>
                  {([["all", "Everyone"], ["current", "Current"], ["upcoming", "Upcoming"], ["past", "Previously assigned"]] as const).map(([key, label]) => (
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

            {canAssign && (
               <details className="mt-3" open={canConfirmAllocation}>
                  <summary className={`${buttonClass({ variant: "primary" })} cursor-pointer list-none`}>+ Assign someone</summary>
                  <Card className="mt-3">
                     <p className="text-sm font-semibold text-ink">Assign someone to {project.name}</p>
                     <p className="mt-1 text-xs text-slate-400">A start date after today schedules a future assignment. The release date is the first day the person is no longer on the project.</p>
                     {!readiness.ready && (
                        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Add a development manager and a team lead first. <Link href={tabHref("leadership")} className="font-medium underline">Go to Leadership</Link></p>
                     )}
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
                     <form action={assignResourceAction} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <input type="hidden" name="projectId" value={pid} />
                        <label className={labelClass}>Person
                           <select name="userId" required defaultValue="" className={panelInput}>
                              <option value="">Select a person</option>
                              {allUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                           </select>
                        </label>
                        <label className={labelClass}>Team lead
                           <select name="teamLeadUserId" required defaultValue={teamLeads.length === 1 ? teamLeads[0].teamLead!.id : ""} className={panelInput}>
                              <option value="">Select team lead</option>
                              {teamLeads.map((team) => <option key={team.id} value={team.teamLead!.id}>{team.teamLead!.fullName}</option>)}
                           </select>
                        </label>
                        <label className={labelClass}>Project role (optional)<input name="projectRole" placeholder="e.g. Developer" className={panelInput} /></label>
                        <label className={labelClass}>Allocation %<input name="allocationPercentage" type="number" min="1" max="100" required placeholder="100" className={panelInput} /></label>
                        <label className={labelClass}>Start date<input name="startDate" type="date" required defaultValue={today} className={panelInput} /></label>
                        <label className={labelClass}>Planned release (optional)<input name="plannedReleaseDate" type="date" className={panelInput} /></label>
                        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" variant="primary">Assign</Button></div>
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
                     <Card><p className="py-4 text-center text-sm text-slate-400">{teamLeads.length === 0 ? "Add a team lead on the Leadership tab, then assign people to them." : "No one matches. Try a different search or filter."}</p></Card>
                  )}
                  {pastRows.length > 0 && (
                     <details className="group" open={show === "past"}>
                        <summary className="cursor-pointer list-none text-sm font-semibold text-slate-600 hover:text-ink" data-testid="assignments-past-heading">
                           Previously on this project ({pastRows.length})
                        </summary>
                        <Card className="mt-2 overflow-hidden p-0!" data-testid="people-list">
                           {pastRows.map((a) => <Fragment key={a.id}>{renderRow(a, true)}</Fragment>)}
                        </Card>
                     </details>
                  )}
               </div>
            ) : (
               <div className="mt-3 space-y-4">
                  {groups.map((group) => (
                     <div key={group.key} data-testid="people-list"><Card className="overflow-hidden p-0!">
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
         </div>
         )}
      </div>
   );
}
