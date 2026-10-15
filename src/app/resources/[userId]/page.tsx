import { requireUser, canViewStaffLevel, hasCapability } from "@/lib/auth";
import { getAuthorizedResourceContext, getAuthorizedResourceHistory } from "@/lib/resource/public";
import { getAuthorizedPerformanceSummary } from "@/lib/performance/public";
import { getAuthorizedUserSkills } from "@/lib/skill/public";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import Avatar from "@/components/ui/Avatar";
import Link from "next/link";
import { available } from "@/lib/insights/availability";
import { getResourceManageContext } from "@/lib/resourceManage";
import ResourceActions from "@/components/ResourceActions";
import WarningBadge from "@/components/WarningBadge";
import InfoTabs, { type InfoTab } from "@/components/InfoTabs";
import { AllocationBar, ProjectChips } from "@/components/AllocationBar";
import { projectColor } from "@/lib/allocationList";
import ResourceFeedback, { type ResourceFeedbackParams } from "@/components/ResourceFeedback";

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

   // Load data concurrently from public contracts
   const [resourceResult, performanceResult, skillResult, historyResult] = await Promise.all([
      available(() => getAuthorizedResourceContext(currentUser, uid), "Resource data could not be loaded."),
      available(() => getAuthorizedPerformanceSummary(currentUser, uid), "Performance data could not be loaded."),
      available(() => getAuthorizedUserSkills(currentUser, uid), "Skills could not be loaded."),
      available(() => getAuthorizedResourceHistory(currentUser, uid), "Assignment history could not be loaded."),
   ]);
   if (resourceResult.status === "UNAVAILABLE") return <div role="status" className="p-8 text-amber-800">{resourceResult.reason}</div>;
   const resourceCtx = resourceResult.data;
   const performanceSummary = performanceResult.status === "AVAILABLE" ? performanceResult.data : null;
   const skills = skillResult.status === "AVAILABLE" ? skillResult.data : [];
   const history = historyResult.status === "AVAILABLE" ? historyResult.data : [];

   if (!resourceCtx) return <div className="p-8 text-slate-500">User not found.</div>;

   const activeAssignments = resourceCtx.currentAssignments.filter((a) => a.status !== "RELEASED" && a.status !== "CANCELLED");
   const futureAssignments = resourceCtx.futureAssignments;
   const currentIds = new Set([...activeAssignments, ...futureAssignments].map((a) => a.assignmentId));
   // History: everything that is neither current nor upcoming and was not cancelled.
   const releasedAssignments = history.filter((h) => !currentIds.has(h.assignmentId) && h.status !== "CANCELLED");

   const canAssign = hasCapability(currentUser, "canAssignResources");
   const canRelease = hasCapability(currentUser, "canScheduleRelease");
   const canMove = canAssign && canRelease;
   const manageContext = canAssign || canRelease ? await getResourceManageContext(uid) : null;


   const capacityItems = activeAssignments.map((a) => ({ projectId: a.projectId, name: a.projectName, percent: a.allocationPercentage }));
   const dayText = (date: Date | null) => (date ? date.toLocaleDateString() : "—");
   const noProjectNeeded = resourceCtx.allocationStatus === "BENCH" && !resourceCtx.requiresProject;
   const statusLabel = noProjectNeeded ? "No project needed" : (ALLOCATION_STATUS_LABEL[resourceCtx.allocationStatus] ?? resourceCtx.allocationStatus);
   const statusVariant = noProjectNeeded ? "neutral" : resourceCtx.allocationStatus === "OVERALLOCATED" ? "danger" : resourceCtx.allocationStatus === "BENCH" ? "success" : resourceCtx.allocationStatus === "FULLY_ALLOCATED" ? "neutral" : "warning";
   const warning = performanceSummary?.warningStatus;

   const rowClass = "flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 py-2.5 last:border-0";
   const empty = (text: string) => <p className="py-4 text-center text-sm text-slate-400">{text}</p>;

   const projectsTab = (
      <div data-testid="current-assignments">
         {activeAssignments.map((a) => (
            <div key={a.assignmentId} className={rowClass} data-testid="current-assignment">
               <span className="h-2 w-2 rounded-full" style={{ background: projectColor(a.projectId) }} aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <p className="font-medium text-ink">{a.projectName} <span className="font-mono text-xs text-slate-400">{a.projectCode}</span></p>
                  <p className="text-xs text-slate-500">{[a.projectRole, a.teamLeadName && `Team Lead ${a.teamLeadName}`, a.developmentManagerName && `DM ${a.developmentManagerName}`].filter(Boolean).join(" · ") || "—"}</p>
               </div>
               <span className="text-xs text-slate-500">Since {dayText(a.startDate)}{a.plannedReleaseDate ? ` · Leaves ${dayText(a.plannedReleaseDate)}` : ""}</span>
               <Badge variant={a.status === "ACTIVE" ? "success" : "warning"}>{ASSIGNMENT_STATUS_LABEL[a.status] ?? a.status}</Badge>
               <span className="w-12 text-right font-semibold text-ink">{a.allocationPercentage}%</span>
            </div>
         ))}
         {activeAssignments.length === 0 && empty(noProjectNeeded ? "No current assignments. People outside Project Delivery are not expected to be on a project." : "No current assignments. This person is on the bench.")}
      </div>
   );

   const upcomingTab = (
      <div>
         {futureAssignments.map((a) => (
            <div key={a.assignmentId} className={rowClass} data-testid="future-assignment">
               <span className="h-2 w-2 rounded-full" style={{ background: projectColor(a.projectId) }} aria-hidden />
               <div className="min-w-[160px] flex-1">
                  <p className="font-medium text-ink">{a.projectName}</p>
                  <p className="text-xs text-slate-500">{[a.projectRole, a.teamLeadName && `Team Lead ${a.teamLeadName}`].filter(Boolean).join(" · ") || "—"}</p>
               </div>
               <span className="text-xs text-slate-500">Starts {dayText(a.startDate)}{a.plannedReleaseDate ? ` · Leaves ${dayText(a.plannedReleaseDate)}` : ""}</span>
               <span className="w-12 text-right font-semibold text-ink">{a.allocationPercentage}%</span>
            </div>
         ))}
         {resourceCtx.upcomingReleases.map((r) => (
            <div key={`release-${r.assignmentId}`} className={rowClass}>
               <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden />
               <p className="min-w-[160px] flex-1 font-medium text-ink">{r.projectName} <span className="font-normal text-slate-500">· {r.allocationPercentage}% leaving</span></p>
               <span className="text-xs text-slate-500">Leaves {dayText(r.releaseDate)}</span>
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
               <span className="text-xs text-slate-500">{dayText(h.startDate)} to {dayText(h.endDate ?? h.plannedReleaseDate)}</span>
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
         <Link href="/me" className="mt-3 inline-block text-xs font-medium text-primary hover:underline">View full performance →</Link>
      </div>
   ) : (
      empty("Performance data is not available.")
   );

   const tabs: InfoTab[] = [
      { key: "projects", label: "Projects", count: activeAssignments.length, content: projectsTab },
      { key: "upcoming", label: "Upcoming", count: futureAssignments.length + resourceCtx.upcomingReleases.length, content: upcomingTab },
      { key: "history", label: "History", count: releasedAssignments.length, content: historyTab },
      { key: "skills", label: "Skills", count: skills.length, content: skillsTab },
      { key: "performance", label: "Performance", content: performanceTab },
   ];

   return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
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
                  {resourceCtx.isShared && <Badge variant="warning">Shared</Badge>}
               </div>
               <p className="mt-1 text-sm text-slate-500">
                  {(showLevel ? resourceCtx.roleName : resourceCtx.jobTitle) ?? "—"}
                  {resourceCtx.departmentName && <span> &middot; {resourceCtx.departmentName}</span>}
               </p>
            </div>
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
               <p className="text-sm">
                  <span className={`font-semibold ${resourceCtx.totalAllocation > 100 ? "text-rose-600" : "text-ink"}`}>{resourceCtx.totalAllocation}% allocated</span>
                  <span className="text-slate-500"> · {resourceCtx.availableCapacity}% free</span>
               </p>
            </div>
            <div className="mt-3"><AllocationBar items={capacityItems} label={`${resourceCtx.totalAllocation}% allocated`} /></div>
            <div className="mt-3 flex flex-wrap gap-1.5"><ProjectChips items={capacityItems} /></div>
         </Card>

         {manageContext && (
            <ResourceActions
               userId={uid}
               userName={resourceCtx.fullName}
               context={manageContext}
               canAssign={canAssign}
               canRelease={canRelease}
               canMove={canMove}
               initialMode={sp.manage === "move" || sp.manage === "assign" ? sp.manage : null}
               initialProjectId={Number.isInteger(Number(sp.to)) && Number(sp.to) > 0 ? Number(sp.to) : null}
            />
         )}

         <InfoTabs tabs={tabs} />
      </div>
   );
}
