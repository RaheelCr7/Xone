import Link from "next/link";
import { requireUser } from "@/lib/auth";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import { Hero, KpiTile, SectionCard, MiniBar } from "@/components/HomeBits";
import { getEmployeeHome } from "@/lib/insights/employeeHome";
import { formatLeaveRange } from "@/lib/leave/leaveRules";
import { AvailabilityBadge } from "@/app/leave/LeaveBits";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getSetupChecklist, type SetupStep } from "@/lib/insights/setupChecklist";

const STATE_LABEL = { SINGLE: "On a project", SHARED: "Shared across projects", BENCH: "On the bench", NO_PROJECT: "No project needed" } as const;
const AVAILABILITY_TEXT = { AVAILABLE: "Available", ON_LEAVE: "On leave", PARTIAL: "Partial", INACTIVE: "Inactive" } as const;
const unavailable = (reason: string) => <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{reason}</p>;

export default async function HomePage() {
   const user = await requireUser();
   const home = await getEmployeeHome(user);
   // Admin setup checklist: only for people who can act on it (Super Admin or project/assignment administrators).
   const showChecklist = isSuperAdmin(user) || hasCapability(user, "canEditAssignment") || hasCapability(user, "canManageProjectTeams") || hasCapability(user, "canEditProjects");
   let checklist: SetupStep[] | null = null;
   if (showChecklist) checklist = await getSetupChecklist().catch(() => null);

   const first = user.fullName.split(" ")[0];
   const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
   const attentionTotal = home.attention.status === "AVAILABLE" ? home.attention.data.total : null;
   const assignmentCount = home.work.status === "AVAILABLE" ? home.work.data.assignments.length : null;
   const summaryParts: string[] = [];
   if (home.work.status === "AVAILABLE") summaryParts.push(home.work.data.state === "BENCH" ? "You are on the bench" : home.work.data.state === "NO_PROJECT" ? "You are not on a project" : `You are on ${assignmentCount} project${assignmentCount === 1 ? "" : "s"}`);
   if (attentionTotal !== null) summaryParts.push(attentionTotal === 0 ? "nothing needs your attention" : `${attentionTotal} item${attentionTotal === 1 ? "" : "s"} need${attentionTotal === 1 ? "s" : ""} your attention`);
   const summary = summaryParts.length > 0 ? `${summaryParts.join(" and ")}.` : "Your work, availability and what needs you today.";
   const doneSteps = checklist ? checklist.filter((step) => step.state === "DONE").length : 0;
   const latestScore = home.performance.status === "AVAILABLE" ? home.performance.data.latestScorePercent : null;

   return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
         <Hero
            name={first}
            dateLabel={today}
            summary={summary}
            actions={[
               { href: "/me", label: "My scorecard" },
               { href: "/resources/my-projects", label: "My projects" },
               { href: "/leave", label: "My leave" },
            ]}
         />

         <div className="stagger mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile
               href="/resources/my-projects"
               label="Projects"
               icon="briefcase"
               tone="indigo"
               value={assignmentCount ?? "—"}
               caption={home.work.status === "AVAILABLE" ? STATE_LABEL[home.work.data.state] : "Unavailable right now"}
            />
            <KpiTile
               href="/leave"
               label="Availability"
               icon="calendar"
               tone={home.availability.status === "AVAILABLE" && home.availability.data.status === "ON_LEAVE" ? "rose" : "green"}
               value={home.availability.status === "AVAILABLE" ? AVAILABILITY_TEXT[home.availability.data.status] : "—"}
               caption={
                  home.availability.status === "AVAILABLE" && home.availability.data.nextApprovedLeave
                     ? `Next leave ${formatLeaveRange({ startDate: home.availability.data.nextApprovedLeave.startDate, endDate: home.availability.data.nextApprovedLeave.endDate, startPortion: home.availability.data.nextApprovedLeave.startPortion, endPortion: "FULL_DAY" })}`
                     : "No upcoming leave"
               }
            />
            <KpiTile
               href="/me"
               label="Latest score"
               icon="chart"
               tone="violet"
               value={latestScore === null ? "—" : `${latestScore}%`}
               ring={latestScore}
               caption={home.performance.status === "AVAILABLE" ? (home.performance.data.periodLabel ? `Period ${home.performance.data.periodLabel}` : "No open period") : "Unavailable right now"}
            />
            <KpiTile
               href="/attention"
               label="Needs attention"
               icon="bell"
               tone={attentionTotal ? "amber" : "green"}
               value={attentionTotal ?? "—"}
               caption={attentionTotal === 0 ? "All clear" : "Open the Attention Centre"}
            />
         </div>

         {checklist && checklist.some((step) => step.state !== "DONE") && (
            <Card className="mt-6">
               <div data-testid="setup-checklist">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                     <h2 className="text-lg font-semibold text-ink">Get XOne ready</h2>
                     <span className="text-sm font-medium text-slate-500" data-testid="setup-progress">{doneSteps} of {checklist.length} done</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={doneSteps}>
                     <div className="animate-grow-x h-full rounded-full bg-gradient-to-r from-sky-500 to-violet-500" style={{ width: `${(doneSteps / checklist.length) * 100}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Work through these in order. Each one links to where it is fixed.</p>
                  <ol className="mt-3 divide-y divide-slate-100">
                     {checklist.map((step, index) => (
                        <li key={step.id} className="flex items-start gap-3 py-2.5 text-sm" data-testid={`setup-step-${step.id}`}>
                           <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${step.state === "DONE" ? "bg-emerald-100 text-emerald-700" : step.state === "TODO" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{step.state === "DONE" ? "✓" : index + 1}</span>
                           <div className="min-w-0 flex-1">
                              <Link href={step.href} className={`font-medium ${step.state === "DONE" ? "text-slate-400 line-through" : "text-sky-700 hover:text-sky-900"}`}>{step.title}</Link>
                              {step.state !== "DONE" && <p className="mt-0.5 text-slate-500">{step.detail}</p>}
                           </div>
                        </li>
                     ))}
                  </ol>
               </div>
            </Card>
         )}

         <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <SectionCard title="My work" icon="briefcase" href="/resources/my-projects" linkLabel="My projects" className="lg:col-span-2" testId="home-work">
               {home.work.status === "UNAVAILABLE" ? unavailable(home.work.reason) : (
                  <>
                     <p className="mt-3"><Badge variant={home.work.data.state === "BENCH" || home.work.data.state === "NO_PROJECT" ? "neutral" : home.work.data.state === "SHARED" ? "warning" : "success"} className="">{STATE_LABEL[home.work.data.state]}</Badge></p>
                     {home.work.data.assignments.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500" data-testid="home-no-assignments">You are not assigned to a project right now. Your Resource Manager will schedule your next assignment.</p>
                     ) : (
                        <ul className="mt-3 space-y-3">
                           {home.work.data.assignments.map((assignment) => (
                              <li key={assignment.assignmentId} className="rounded-xl bg-slate-50 p-3.5 text-sm transition hover:bg-primary-soft" data-testid="home-assignment">
                                 <div className="flex items-center justify-between gap-3">
                                    <Link href={`/resources/my-projects/${assignment.projectId}`} className="font-semibold text-sky-700 hover:text-sky-900">{assignment.projectName}</Link>
                                    <span className="tabular shrink-0 text-sm font-semibold text-ink">{assignment.allocationPercentage}%</span>
                                 </div>
                                 <div className="mt-2"><MiniBar percent={assignment.allocationPercentage} /></div>
                                 <p className="mt-2 text-slate-500">{assignment.projectRole ? `${assignment.projectRole} · ` : ""}Team Lead: <strong className="text-ink" data-testid="home-team-lead">{assignment.responsibleTeamLead?.fullName ?? "not assigned yet"}</strong> &middot; Development Manager: <strong className="text-ink">{assignment.developmentManager?.fullName ?? "not set"}</strong></p>
                              </li>
                           ))}
                        </ul>
                     )}
                     {home.work.data.upcoming.length > 0 && (
                        <p className="mt-3 text-xs text-slate-500" data-testid="home-upcoming">Upcoming: {home.work.data.upcoming.map((a) => `${a.projectName} from ${a.startDate.toLocaleDateString()}`).join("; ")}</p>
                     )}
                  </>
               )}
            </SectionCard>

            <SectionCard title="Availability" icon="calendar" href="/leave" linkLabel="My Leave" testId="home-availability">
               {home.availability.status === "UNAVAILABLE" ? unavailable(home.availability.reason) : (
                  <>
                     <p className="mt-3"><AvailabilityBadge status={home.availability.data.status} /></p>
                     <p className="mt-3 text-sm text-slate-500" data-testid="home-next-leave">
                        {home.availability.data.nextApprovedLeave
                           ? `Next approved leave: ${formatLeaveRange({ startDate: home.availability.data.nextApprovedLeave.startDate, endDate: home.availability.data.nextApprovedLeave.endDate, startPortion: home.availability.data.nextApprovedLeave.startPortion, endPortion: "FULL_DAY" })}`
                           : "No upcoming approved leave."}
                     </p>
                  </>
               )}
            </SectionCard>
         </div>

         <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <SectionCard title="Performance" icon="chart" href="/me" linkLabel="My scorecard" testId="home-performance">
               {home.performance.status === "UNAVAILABLE" ? unavailable(home.performance.reason) : (
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                     <li className="flex items-center justify-between gap-3"><span>Current period</span><strong className="text-ink">{home.performance.data.periodLabel ?? "none open"}</strong></li>
                     <li className="flex items-center justify-between gap-3"><span>My review this period</span><strong className="text-ink">{home.performance.data.myReviewStatus ? home.performance.data.myReviewStatus.toLowerCase() : "not scored yet"}</strong></li>
                     <li className="flex items-center justify-between gap-3"><span>Latest approved score</span><strong className="text-ink">{home.performance.data.latestScorePercent === null ? "—" : `${home.performance.data.latestScorePercent}%`}</strong></li>
                  </ul>
               )}
            </SectionCard>

            <SectionCard title="Needs your attention" icon="bell" href="/attention" linkLabel="Attention Centre" className="lg:col-span-2" testId="home-attention">
               {home.attention.status === "UNAVAILABLE" ? unavailable(home.attention.reason) : home.attention.data.items.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500" data-testid="home-attention-empty">Nothing needs your attention right now.</p>
               ) : (
                  <ul className="mt-3 space-y-2">
                     {home.attention.data.items.map((item) => (
                        <li key={item.id} className={`flex items-center gap-3 rounded-xl border-l-4 bg-slate-50 px-3 py-2.5 text-sm ${item.severity === "CRITICAL" ? "border-rose-500" : item.severity === "WARNING" ? "border-amber-500" : "border-slate-300"}`}>
                           <Badge variant={item.severity === "CRITICAL" ? "danger" : item.severity === "WARNING" ? "warning" : "neutral"} className="shrink-0">{item.severity}</Badge>
                           {item.actionUrl ? <Link href={item.actionUrl} className="min-w-0 flex-1 font-medium text-sky-700 hover:text-sky-900">{item.title}</Link> : <span className="min-w-0 flex-1 font-medium text-ink">{item.title}</span>}
                        </li>
                     ))}
                     {home.attention.data.total > home.attention.data.items.length && <li className="text-xs text-slate-400">and {home.attention.data.total - home.attention.data.items.length} more in the Attention Centre</li>}
                  </ul>
               )}
            </SectionCard>
         </div>

         {home.responsibilities.status === "AVAILABLE" && (home.responsibilities.data.scoringDue !== null || home.responsibilities.data.leaveApprovalsWaiting > 0 || home.responsibilities.data.performanceApprovalsWaiting > 0 || home.responsibilities.data.managedProjects.length > 0) && (
            <Card className="mt-6">
               <div data-testid="home-responsibilities">
                  <h2 className="text-lg font-semibold text-ink">My responsibilities</h2>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                     {home.responsibilities.data.scoringDue !== null && <li>Reviews to score: <Link href="/team" className="font-semibold text-sky-700">{home.responsibilities.data.scoringDue}</Link></li>}
                     {home.responsibilities.data.performanceApprovalsWaiting > 0 && <li>Reviews awaiting my approval: <Link href="/approvals" className="font-semibold text-sky-700">{home.responsibilities.data.performanceApprovalsWaiting}</Link></li>}
                     {home.responsibilities.data.leaveApprovalsWaiting > 0 && <li>Leave requests awaiting my decision: <Link href="/leave/approvals" className="font-semibold text-sky-700">{home.responsibilities.data.leaveApprovalsWaiting}</Link></li>}
                     {home.responsibilities.data.managedProjects.map((project) => (
                        <li key={project.projectId}>Project <Link href={`/resources/my-projects/${project.projectId}`} className="font-semibold text-sky-700">{project.name}</Link>: <Badge variant={project.state === "READY" ? "success" : "danger"} className="">{project.state}</Badge>{project.blockers.length > 0 && <span className="text-slate-500"> {project.blockers.join(" ")}</span>}</li>
                     ))}
                  </ul>
               </div>
            </Card>
         )}
         {home.responsibilities.status === "UNAVAILABLE" && <div className="mt-6">{unavailable(home.responsibilities.reason)}</div>}
      </div>
   );
}
