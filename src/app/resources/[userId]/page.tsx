import { hasEmployeeProfilePermission } from "@/lib/employeeProfile";
import NoAccess from "@/components/NoAccess";
import { buttonClass } from "@/components/ui/buttonStyles";
import NavIcon from "@/components/NavIcon";
import { SCORING_ENABLED } from "@/lib/features";
import { projectFill } from "@/lib/project/colors";
import { requireUser, canViewStaffLevel, hasCapability } from "@/lib/auth";
import { canManageLeave } from "@/lib/leave/leaveService";
import { getAuthorizedResourceContext, getAuthorizedResourceHistory } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Link from "next/link";
import { available } from "@/lib/insights/availability";
import { getResourceManageContext } from "@/lib/resourceManage";
import ResourceProjectActions from "@/components/ResourceProjectActions";
import ActionPicker from "@/components/ActionPicker";
import { assignResourceAction, moveResourceAction, scheduleReleaseAction, changeReleaseAction } from "@/app/admin/projects/[projectId]/actions";
import WarningBadge from "@/components/WarningBadge";
import InfoTabs, { type InfoTab } from "@/components/InfoTabs";
import { AllocationBar, ProjectChips } from "@/components/AllocationBar";
import ResourceFeedback, { type ResourceFeedbackParams } from "@/components/ResourceFeedback";
import { getLeadershipProjects } from "@/lib/projectMembership";
import { PROJECT_RELATION_LABEL } from "@/lib/projectMembershipCore";

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   RELEASE_SCHEDULED: "Release Scheduled",
   RELEASED: "Released",
   CANCELLED: "Cancelled",
};

const ALLOCATION_STATUS_LABEL: Record<string, string> = {
   BENCH: "On bench",
   PARTIALLY_AVAILABLE: "Partly free",
   FULLY_ALLOCATED: "Fully allocated",
   OVERALLOCATED: "Over allocated",
};

const TREND_LABEL: Record<string, string> = {
   improving: "↑ Improving",
   declining: "↓ Declining",
   stable: "→ Stable",
   no_data: "No data",
};

export default async function Resource360Page({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<ResourceFeedbackParams & { manage?: string; to?: string }> }) {
   const currentUser = await requireUser();
   const showLevel = canViewStaffLevel(currentUser);
   const { userId } = await params;
   const uid = Number(userId);
   const sp = await searchParams;
   if (!Number.isSafeInteger(uid) || uid <= 0) return <NoAccess title="Employee unavailable" message="Employee not found or outside your resource visibility." />;

   // Load data concurrently from public contracts
   const [resourceResult, performanceResult, skillResult, historyResult] = await Promise.all([
      available(() => getAuthorizedResourceContext(currentUser, uid), "Resource data could not be loaded."),
      available(() => SCORING_ENABLED ? getAuthorizedPerformanceSummary(currentUser, uid) : Promise.resolve(null), "Performance data could not be loaded."),
      available(() => getAuthorizedUserSkills(currentUser, uid), "Skills could not be loaded."),
      available(() => getAuthorizedResourceHistory(currentUser, uid), "Assignment history could not be loaded."),
   ]);
   if (resourceResult.status === "UNAVAILABLE") return <div role="status" className="p-8 text-amber-800">{resourceResult.reason}</div>;
   const resourceCtx = resourceResult.data;
   const performanceSummary = performanceResult.status === "AVAILABLE" ? performanceResult.data : null;
   const skills = skillResult.status === "AVAILABLE" ? skillResult.data : [];
   const history = historyResult.status === "AVAILABLE" ? historyResult.data : [];

   if (!resourceCtx) return <NoAccess title="Employee unavailable" message="Employee not found or outside your resource visibility. Ask your administrator to review your role’s resource visibility." />;

   const activeAssignments = resourceCtx.currentAssignments.filter((a) => a.status !== "RELEASED" && a.status !== "CANCELLED");
   const leadershipProjects = (await getLeadershipProjects(uid)).filter(p => p.status !== "COMPLETED" && p.status !== "CANCELLED");
   const allAssignments = [...activeAssignments, ...resourceCtx.futureAssignments];
   const leadershipOnlyProjects = leadershipProjects.filter(p => !allAssignments.some(a => a.projectId === p.id));
   const projectCount = new Set([...allAssignments.map(a => a.projectId), ...leadershipProjects.map(p => p.id)]).size;
   const leadershipWithoutBooking = activeAssignments.length === 0 && leadershipProjects.length > 0;
   const futureAssignments = resourceCtx.futureAssignments;
   const currentIds = new Set([...activeAssignments, ...futureAssignments].map((a) => a.assignmentId));
   // History: everything that is neither current nor upcoming and was not cancelled.
   const releasedAssignments = history.filter((h) => !currentIds.has(h.assignmentId) && h.status !== "CANCELLED");

   const projectHrefBase = hasCapability(currentUser, "canViewProjects") ? "/admin/projects" : hasCapability(currentUser, "canViewResources") || hasCapability(currentUser, "canViewAllResources") ? "/resources/pmo/projects" : "/resources/my-projects";
   const canAssign = hasCapability(currentUser, "canAssignResources");
   const canRelease = hasCapability(currentUser, "canScheduleRelease");
   const canMove = canAssign && canRelease;
   const canEditStart = hasCapability(currentUser, "canEditAssignment");
   const manageContext = canAssign || canRelease || canEditStart ? await getResourceManageContext(uid) : null;
   const canManageLeadership = hasCapability(currentUser, "canEditProjects") && hasCapability(currentUser, "canManageProjectTeams");
   const initialProjectId = Number.isInteger(Number(sp.to)) && Number(sp.to) > 0 ? Number(sp.to) : null;
   const bookingActions = (assignmentId: number) => {
      const booking = [...(manageContext?.assignments ?? []), ...(manageContext?.upcomingAssignments ?? [])].find(a => a.id === assignmentId);
      if (!booking || (booking.isLeadershipBooking && !canManageLeadership)) return null;
      return <ResourceProjectActions assignment={booking} targets={manageContext!.targets} returnTo={`/resources/${uid}`} canRelease={canRelease} canMove={canMove} canEditStart={canEditStart} initialMove={sp.manage === "move" && booking.id === manageContext?.assignments[0]?.id} initialProjectId={initialProjectId} />;
   };


   const capacityItems = activeAssignments.map((a) => ({ projectId: a.projectId, name: a.projectName, percent: a.allocationPercentage }));
   const dayText = (date: Date | null) => (date ? date.toLocaleDateString() : "—");
   const noProjectNeeded = projectCount === 0 && resourceCtx.allocationStatus === "BENCH" && !resourceCtx.requiresProject;
   const statusLabel = leadershipWithoutBooking ? "On a project" : noProjectNeeded ? "No project needed" : (ALLOCATION_STATUS_LABEL[resourceCtx.allocationStatus] ?? resourceCtx.allocationStatus);
   const statusVariant = leadershipWithoutBooking ? "success" : noProjectNeeded ? "neutral" : resourceCtx.allocationStatus === "OVERALLOCATED" ? "danger" : resourceCtx.allocationStatus === "BENCH" ? "success" : resourceCtx.allocationStatus === "FULLY_ALLOCATED" ? "neutral" : "warning";
   const warning = performanceSummary?.warningStatus;

   const rowClass = "flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 py-2.5 last:border-0";
   const empty = (text: string) => <p className="py-4 text-center text-sm text-slate-400">{text}</p>;

   const projectsTab = (
      <div data-testid="current-assignments">
         <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-sm font-semibold text-ink">Assigned projects</h2><p className="mt-1 text-xs text-slate-500">Current and upcoming projects, including leadership roles.</p></div>
         </div>
         {leadershipOnlyProjects.map(project => (
            <div key={`leadership-${project.id}`} className={rowClass} data-testid="current-leadership-project">
               <span className="h-2 w-2 rounded-full" style={{ background: projectFill(project.id) }} aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <Link href={`${projectHrefBase}/${project.id}`} className="font-medium text-primary hover:text-ink">{project.name}</Link>
                  <p className="text-xs font-medium text-slate-600">{(showLevel ? resourceCtx.roleName : resourceCtx.jobTitle) ?? "Role not set"}</p><p className="text-xs text-slate-500">Project responsibility: {project.relations.map(r => PROJECT_RELATION_LABEL[r]).join(" · ")}</p>
               </div>
               <Badge variant={project.status === "ACTIVE" ? "success" : "neutral"}>{project.status === "ACTIVE" ? "Active" : project.status === "PLANNED" ? "Planned" : "On hold"}</Badge>
               <span className="text-xs text-slate-500">Allocation not recorded</span>
            </div>
         ))}
         {allAssignments.map((a) => (
            <div key={a.assignmentId} className={rowClass} data-testid="current-assignment">
               <span className="h-2 w-2 rounded-full" style={{ background: projectFill(a.projectId) }} aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <p className="font-medium text-ink"><Link href={`${projectHrefBase}/${a.projectId}`} className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80">{a.projectName}</Link> <span className="font-mono text-xs text-slate-400">{a.projectCode}</span></p>
                  <p className="text-xs font-medium text-slate-600">{(showLevel ? resourceCtx.roleName : resourceCtx.jobTitle) ?? "Role not set"}</p><p className="text-xs text-slate-500">Project responsibility: {[...new Set([...(leadershipProjects.find(p => p.id === a.projectId)?.relations.map(r => PROJECT_RELATION_LABEL[r]) ?? []), a.projectRole, a.teamLeadName && `Team Lead ${a.teamLeadName}`, a.developmentManagerName !== resourceCtx.fullName && a.developmentManagerName && `DM ${a.developmentManagerName}`].filter(Boolean))].join(" · ") || "—"}</p>
               </div>
               <span className="text-xs text-slate-500">{a.startDate > new Date() ? "Starts" : "Since"} {dayText(a.startDate)}{a.plannedReleaseDate ? ` · Leaves ${dayText(a.releaseDate ?? a.plannedReleaseDate)}` : ""}</span>
               <Badge variant={a.status === "ACTIVE" ? "success" : "warning"}>{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge>
               <span className="w-12 text-right font-semibold text-ink">{a.allocationPercentage}%</span>
               {bookingActions(a.assignmentId)}
            </div>
         ))}
         {projectCount === 0 && empty(noProjectNeeded ? "No current assignments. People outside Project Delivery are not expected to be on a project." : "No current assignments. This person is on the bench.")}
         {manageContext && canAssign && <div className="mt-4 border-t border-slate-100 pt-3"><ActionPicker
            userId={uid} userName={resourceCtx.fullName} returnTo={`/resources/${uid}`} today={new Date().toISOString().slice(0, 10)} freeAllocation={resourceCtx.availableCapacity}
            assignments={manageContext.assignments.map(a => ({ id: a.id, projectId: a.projectId, projectName: a.projectName, allocationPercentage: a.allocationPercentage, canMove: false, canRelease: false, releaseMode: "schedule", moveMin: "", releaseMin: "", releaseDefault: "" }))}
            targets={manageContext.targets.filter(t => !allAssignments.some(a => a.projectId === t.projectId))} canAssign={canAssign} initialMode={sp.manage === "assign" ? "assign" : null} initialProjectId={initialProjectId}
            actions={{ assign: assignResourceAction, move: moveResourceAction, scheduleRelease: scheduleReleaseAction, changeRelease: changeReleaseAction }}
         /></div>}
      </div>
   );

   const upcomingTab = (
      <div>
         {futureAssignments.map((a) => (
            <div key={a.assignmentId} className={rowClass} data-testid="future-assignment">
               <span className="h-2 w-2 rounded-full" style={{ background: projectFill(a.projectId) }} aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <Link href={`${projectHrefBase}/${a.projectId}`} className="font-medium text-primary hover:text-ink">{a.projectName} →</Link>
                  <p className="text-xs text-slate-500">{[a.projectRole, a.teamLeadName && `Team Lead ${a.teamLeadName}`].filter(Boolean).join(" · ") || "—"}</p>
               </div>
               <span className="text-xs text-slate-500">Starts {dayText(a.startDate)}{a.plannedReleaseDate ? ` · Leaves ${dayText(a.releaseDate ?? a.plannedReleaseDate)}` : ""}</span>
               <span className="w-12 text-right font-semibold text-ink">{a.allocationPercentage}%</span>
               {bookingActions(a.assignmentId)}
            </div>
         ))}
         {resourceCtx.upcomingReleases.map((r) => (
            <div key={`release-${r.assignmentId}`} className={rowClass}>
               <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden />
               <p className="min-w-[160px] flex-1 font-medium text-ink">{r.projectName} <span className="font-normal text-slate-500">· {r.allocationPercentage}% leaving</span></p>
               <span className="text-xs text-slate-500">Leaves {dayText(r.displayReleaseDate ?? r.releaseDate)}</span>
            </div>
         ))}
         {futureAssignments.length === 0 && resourceCtx.upcomingReleases.length === 0 && empty("Nothing scheduled. No moves or releases are planned.")}
      </div>
   );

   const historyTab = (
      <div>
         {releasedAssignments.map((h) => (
            <div key={h.assignmentId} className={rowClass} data-testid="history-assignment">
               <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <p className="font-medium text-ink">{h.projectName}</p>
                  <p className="text-xs text-slate-500">{[h.projectRole, h.teamLeadName && `Team Lead ${h.teamLeadName}`, h.developmentManagerName && `DM ${h.developmentManagerName}`].filter(Boolean).join(" · ") || "—"}</p>
               </div>
               <span className="text-xs text-slate-500">{dayText(h.startDate)} to {dayText(h.endDate ?? h.releaseDate ?? h.plannedReleaseDate)}</span>
               <Badge variant="neutral">{ASSIGNMENT_STATUS_LABEL[h.status] ?? h.status}</Badge>
               <span className="w-12 text-right font-semibold text-ink">{h.allocationPercentage}%</span>
            </div>
         ))}
         {releasedAssignments.length === 0 && empty("No past projects yet.")}
      </div>
   );

   const skillsTab = skills.length === 0 ? (
      empty("No skills recorded yet. Skills make it possible to match this person to requests.")
   ) : (
      <div className="flex flex-wrap gap-2">
         {skills.map((us) => (
            <span key={us.skillId} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-sm text-ink" title={us.category}>
               {us.isPrimary && <span aria-label="Primary skill">★</span>}
               {us.skillName}
               <span className="text-xs text-slate-500">{us.proficiencyLevel.charAt(0) + us.proficiencyLevel.slice(1).toLowerCase()} · {us.yearsExperience}y</span>
            </span>
         ))}
      </div>
   );

   const performanceTab = performanceSummary ? (
      <div>
         <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
               <p className="text-xs text-slate-500">This month</p>
               <p className="text-xl font-semibold text-ink">{performanceSummary.currentScore ?? "—"}%</p>
            </div>
            <div>
               <p className="text-xs text-slate-500">Last month</p>
               <p className="text-xl font-semibold text-slate-600">{performanceSummary.previousScore ?? "—"}%</p>
            </div>
            <div>
               <p className="text-xs text-slate-500">Trend</p>
               <p className="text-xl font-medium text-slate-600">{TREND_LABEL[performanceSummary.trend] ?? "—"}</p>
            </div>
            <div>
               <p className="text-xs text-slate-500">Status</p>
               {warning && <WarningBadge status={warning} />}
            </div>
         </div>
         {performanceSummary.weeklyTrend.length > 0 && (
            <div className="mt-4">
               <p className="text-xs text-slate-500">Last 12 weeks</p>
               <div className="mt-2 flex items-end gap-1">
                  {performanceSummary.weeklyTrend.slice(-12).map((point, i) => (
                     <div key={i} className="flex flex-1 flex-col items-center gap-1">
                        <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(4, point.percent)}px` }} />
                        <span className="text-[10px] text-slate-400">{point.isoWeek}</span>
                     </div>
                  ))}
               </div>
            </div>
         )}
         <Link href="/me" className="mt-3 inline-block text-xs font-medium text-primary hover:text-ink">View full performance →</Link>
      </div>
   ) : (
      empty("Performance data is not available.")
   );

   const tabs: InfoTab[] = [
      { key: "projects", label: "Projects", count: projectCount, content: projectsTab },
      { key: "upcoming", label: "Upcoming", count: futureAssignments.length + resourceCtx.upcomingReleases.length, content: upcomingTab },
      { key: "history", label: "History", count: releasedAssignments.length, content: historyTab },
      { key: "skills", label: "Skills", count: skills.length, content: skillsTab },
      ...(SCORING_ENABLED ? [{ key: "performance", label: "Performance", content: performanceTab }] : []),
   ];

   return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
         <Link href={hasCapability(currentUser, "canViewResources") || hasCapability(currentUser, "canViewBench") ? "/resources?view=list" : "/resources/my-projects"} className={`${buttonClass({ variant: "outline" })} mb-5 inline-flex items-center gap-2 no-underline`} data-testid="resource-back">
            <span aria-hidden>←</span> Back
         </Link>
         {[performanceResult, skillResult, historyResult].filter((result) => result.status === "UNAVAILABLE").map((result) => result.status === "UNAVAILABLE" && <p key={result.reason} role="status" className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{result.reason}</p>)}
         <ResourceFeedback
            sp={sp}
            userName={resourceCtx.fullName}
            returnTo={`/resources/${uid}`}
            actorId={currentUser.id}
            canAssign={canAssign}
            canConfirmMove={canMove || hasCapability(currentUser, "canEditAssignment")}
         />

         <div className="flex flex-wrap items-center gap-4">
            <Avatar name={resourceCtx.fullName} size={56} />
            <div className="min-w-0 flex-1">
               <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-ink sm:text-3xl">{resourceCtx.fullName}</h1>
                  <Badge variant={statusVariant}>{statusLabel}</Badge>
                  {projectCount > 1 && <Badge variant="warning">Shared</Badge>}
               </div>
               <p className="mt-1 text-sm text-slate-500">
                  {(showLevel ? resourceCtx.roleName : resourceCtx.jobTitle) ?? "—"}
                  {resourceCtx.departmentName && <span> &middot; {resourceCtx.departmentName}</span>}
               </p>
            </div>
            {canManageLeave(currentUser) && <Link href={`/leave/manage/${uid}`} className={`${buttonClass({ variant: "outline" })} inline-flex items-center gap-2`} data-testid="record-leave"><NavIcon id="calendar" className="h-4 w-4" />Record leave</Link>}
            {hasEmployeeProfilePermission(currentUser) && <Link href={`/admin/users/${uid}`} className={`${buttonClass({ variant: "outline" })} inline-flex items-center gap-2`} data-testid="view-employee-profile"><NavIcon id="team" className="h-4 w-4" />View employee profile</Link>}
            {performanceSummary && (
               <div className="text-right">
                  <p className="text-xs text-slate-500">Current KPI</p>
                  <p className="text-2xl font-bold text-ink">{performanceSummary.currentScore ?? "—"}%</p>
                  {warning && <WarningBadge status={warning} />}
               </div>
            )}
         </div>

         <Card className="mt-6" data-testid="capacity-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
               <h2 className="text-sm font-semibold text-ink">Capacity</h2>
               {leadershipWithoutBooking ? <p className="text-sm font-medium text-ink">Project leadership assigned</p> : <p className="text-sm">
                  <span className={`font-semibold ${resourceCtx.totalAllocation > 100 ? "text-rose-600" : "text-ink"}`}>{resourceCtx.totalAllocation}% allocated</span>
                  <span className="text-slate-500"> · {resourceCtx.availableCapacity}% free</span>
               </p>}
            </div>
            {leadershipWithoutBooking ? <p className="mt-2 text-sm text-slate-500">Assigned to {leadershipProjects.map(p => p.name).join(", ")}. Allocation percentages have not been recorded for these leadership roles.</p> : <div className="mt-3"><AllocationBar items={capacityItems} label={`${resourceCtx.totalAllocation}% allocated`} /></div>}
            {(resourceCtx.currentAssignments.length > 0 || resourceCtx.futureAssignments.length > 0) && <p className="mt-3 text-sm text-slate-600" data-testid="overall-resource-release">
               {resourceCtx.availableFrom ? <>Assigned through <strong>{dayText(new Date(resourceCtx.availableFrom.getTime() - 86_400_000))}</strong> · Available from <strong>{dayText(resourceCtx.availableFrom)}</strong></> : "Overall release date is not set. One or more projects have no end date."}
            </p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
               {(capacityItems.length > 0 || leadershipOnlyProjects.length === 0) && <ProjectChips items={capacityItems} hrefBase={projectHrefBase} />}
               {leadershipOnlyProjects.map(project => <Link key={project.id} href={`${projectHrefBase}/${project.id}`} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-slate-50">{project.name} · {project.relations.map(r => PROJECT_RELATION_LABEL[r]).join(", ")}</Link>)}
            </div>
         </Card>

         <InfoTabs tabs={tabs} />
      </div>
   );
}
