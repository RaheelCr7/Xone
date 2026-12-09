import { SCORING_ENABLED } from "@/lib/features";
import { employeeRole } from "@/lib/employeeRole";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import Badge from "@/components/ui/Badge";
import { Hero, KpiTile, SectionCard, MiniBar } from "@/components/HomeBits";
import { getEmployeeHome } from "@/lib/insights/employeeHome";
import { formatLeaveRange } from "@/lib/leave/leaveRules";
import { AvailabilityBadge } from "@/app/leave/LeaveBits";
import { hasCapability } from "@/lib/auth";
import { PROJECT_RELATION_LABEL } from "@/lib/projectMembershipCore";
import { prisma } from "@/lib/prisma";
import { getProjectViewForActor } from "@/lib/projectAccess";
import ProjectTeamHierarchy from "@/components/ProjectTeamHierarchy";
import NavIcon from "@/components/NavIcon";

const STATE_LABEL = { SINGLE: "On a project", SHARED: "Shared across projects", BENCH: "On the bench", NO_PROJECT: "No project needed" } as const;
const AVAILABILITY_TEXT = { AVAILABLE: "Available", ON_LEAVE: "On leave", PARTIAL: "Partial", INACTIVE: "Inactive" } as const;
const unavailable = (reason: string) => <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{reason}</p>;

export default async function HomePage() {
   const user = await requireUser();
   const home = await getEmployeeHome(user);
   const [headedDepartments, directReports] = await Promise.all([
      prisma.department.count({ where: { hodId: user.id, active: true } }),
      prisma.user.count({ where: { reportsToId: user.id, isActive: true } }),
   ]);
   const canOpenLeaveApprovals = headedDepartments > 0 || directReports > 0 || hasCapability(user, "canManageLeaveTypes") || (home.responsibilities.status === "AVAILABLE" && home.responsibilities.data.leaveApprovalsWaiting > 0);
   const first = user.fullName.split(" ")[0];
   const today = new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long" });
   const attentionTotal = home.attention.status === "AVAILABLE" ? home.attention.data.total : null;
   const assignmentCount = home.work.status === "AVAILABLE" ? home.work.data.projectCount : null;
   const summaryParts: string[] = [];
   if (home.work.status === "AVAILABLE") summaryParts.push(home.work.data.state === "BENCH" ? "You are on the bench" : home.work.data.state === "NO_PROJECT" ? "You are not on a project" : `You are on ${assignmentCount} project${assignmentCount === 1 ? "" : "s"}`);
   if (attentionTotal !== null) summaryParts.push(attentionTotal === 0 ? "nothing needs your attention" : `${attentionTotal} item${attentionTotal === 1 ? "" : "s"} need${attentionTotal === 1 ? "s" : ""} your attention`);
   const summary = summaryParts.length > 0 ? `${summaryParts.join(" and ")}.` : "Your work, availability and what needs you today.";
   const latestScore = home.performance.status === "AVAILABLE" ? home.performance.data.latestScorePercent : null;
   const work = home.work.status === "AVAILABLE" ? home.work.data : null;
   const leadershipOnly = work ? work.leadershipProjects.filter(p => !work.assignments.some(a => a.projectId === p.id)) : [];
   const managedTeamViews = await Promise.all((work?.leadershipProjects ?? []).filter(project => project.developmentManagerUserId === user.id).map(project => getProjectViewForActor(user, project.id)));

   return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
         <Hero
            name={first}
            dateLabel={today}
            summary={summary}
            actions={[
               { href: "/resources/my-projects", label: "View projects", icon: "briefcase" },
               { href: "/leave", label: "Request leave", icon: "calendar" },
               ...(SCORING_ENABLED ? [{ href: "/me", label: "My scorecard", icon: "chart" as const }] : []),
               ...(canOpenLeaveApprovals ? [{ href: "/leave/approvals", label: "Leave approvals", icon: "check" as const }] : []),
            ]}
         />

         <div className={`stagger mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 ${SCORING_ENABLED ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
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
            {SCORING_ENABLED && <KpiTile
               href="/me"
               label="Latest score"
               icon="chart"
               tone="violet"
               value={latestScore === null ? "—" : `${latestScore}%`}
               ring={latestScore}
               caption={home.performance.status === "AVAILABLE" ? (home.performance.data.periodLabel ? `Period ${home.performance.data.periodLabel}` : "No open period") : "Unavailable right now"}
            />}
            <KpiTile
               href="/attention"
               label="Needs attention"
               icon="bell"
               tone={attentionTotal ? "amber" : "green"}
               value={attentionTotal ?? "—"}
               caption={attentionTotal === 0 ? "All clear" : "Open the Attention Centre"}
            />
         </div>

         <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <SectionCard title="My projects" icon="briefcase" href="/resources/my-projects" linkLabel="View all" className="lg:col-span-2" testId="home-work">
               {home.work.status === "UNAVAILABLE" ? unavailable(home.work.reason) : (
                  <>
                     <p className="mt-3"><Badge variant={home.work.data.state === "BENCH" || home.work.data.state === "NO_PROJECT" ? "neutral" : home.work.data.state === "SHARED" ? "warning" : "success"} className="">{STATE_LABEL[home.work.data.state]}</Badge></p>
                     {home.work.data.projectCount === 0 ? (
                        <p className="mt-3 text-sm text-slate-500" data-testid="home-no-assignments">You are not assigned to a project right now. Your Resource Manager will schedule your next assignment.</p>
                     ) : (
                        <ul className="mt-3 space-y-3">
                           {leadershipOnly.map(project => (
                              <li key={`leadership-${project.id}`} className="rounded-xl border border-slate-200 bg-surface p-4 text-sm transition hover:border-primary/30" data-testid="home-leadership-project">
                                 <Link href={`/resources/my-projects/${project.id}`} className="inline-flex min-h-8 items-center font-semibold text-primary no-underline hover:text-ink">{project.name}</Link>
                                 <p className="mt-1 text-sm text-slate-600">{employeeRole(user)}</p><p className="mt-1 text-xs text-slate-500">Project responsibility: {project.relations.map(r => PROJECT_RELATION_LABEL[r]).join(" · ")}</p>
                                 <p className="mt-1 text-sm text-slate-500">{employeeRole(project.projectManager)}: <strong className="text-ink">{project.projectManager?.fullName ?? "not set"}</strong></p>
                                 <p className="mt-1 text-xs text-slate-500">{project.peopleCount} people on project, including leadership</p>
                              </li>
                           ))}
                           {home.work.data.assignments.map((assignment) => (
                              <li key={assignment.assignmentId} className="rounded-xl border border-slate-200 bg-surface p-4 text-sm transition hover:border-primary/30" data-testid="home-assignment">
                                 <div className="flex items-center justify-between gap-3">
                                    <Link href={`/resources/my-projects/${assignment.projectId}`} className="inline-flex min-h-8 items-center font-semibold text-primary no-underline hover:text-ink">{assignment.projectName}</Link>
                                    <span className="tabular shrink-0 text-sm font-semibold text-ink">{assignment.allocationPercentage}%</span>
                                 </div>
                                 <div className="mt-2"><MiniBar percent={assignment.allocationPercentage} /></div>
                                 <p className="mt-2 text-sm text-slate-500">Your role: <strong className="text-ink">{employeeRole(user)}</strong></p>
                                 <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
                                    <div className="flex items-start gap-2"><NavIcon id="team" className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div><dt className="text-xs text-slate-500">Team Lead</dt><dd className="mt-1 font-medium text-ink" data-testid="home-team-lead">{assignment.responsibleTeamLead?.fullName ?? "Not assigned"}</dd></div></div>
                                    <div className="flex items-start gap-2"><NavIcon id="project" className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div><dt className="text-xs text-slate-500">{assignment.projectManager?.roleName ?? "Role not set"}</dt><dd className="mt-1 font-medium text-ink" data-testid="home-project-manager">{assignment.projectManager?.fullName ?? "Not assigned"}</dd></div></div>
                                    <div className="flex items-start gap-2"><NavIcon id="building" className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div><dt className="text-xs text-slate-500">Development Manager</dt><dd className="mt-1 font-medium text-ink">{assignment.developmentManager?.fullName ?? "Not assigned"}</dd></div></div>
                                 </dl>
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

            <SectionCard title="Needs attention" icon="bell" href="/attention" linkLabel="View all" testId="home-attention">
               {home.attention.status === "UNAVAILABLE" ? unavailable(home.attention.reason) : home.attention.data.items.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500" data-testid="home-attention-empty">Nothing needs your attention right now.</p>
               ) : (
                  <ul className="mt-3 space-y-2">
                     {home.attention.data.items.map((item) => (
                        <li key={item.id} className={`flex flex-col items-start gap-2 rounded-xl border-l-4 bg-slate-50 px-3 py-3 text-sm ${item.severity === "CRITICAL" ? "border-rose-500" : item.severity === "WARNING" ? "border-amber-500" : "border-slate-300"}`}>
                           <Badge variant={item.severity === "CRITICAL" ? "danger" : item.severity === "WARNING" ? "warning" : "neutral"} className="shrink-0">{item.severity === "CRITICAL" ? "Urgent" : item.severity === "WARNING" ? "Action needed" : "Update"}</Badge>
                           {item.actionUrl ? <Link href={item.actionUrl} className="min-w-0 flex-1 leading-6 font-medium text-slate-700 no-underline hover:text-primary">{item.title}</Link> : <span className="min-w-0 flex-1 font-medium text-ink">{item.title}</span>}
                        </li>
                     ))}
                     {home.attention.data.total > home.attention.data.items.length && <li className="text-xs text-slate-400">and {home.attention.data.total - home.attention.data.items.length} more in the Attention Centre</li>}
                  </ul>
               )}
            </SectionCard>
         </div>

         {(directReports > 0 || managedTeamViews.some(view => view !== null)) && <SectionCard title="My team hierarchy" icon="briefcase" href="/resources/my-team" linkLabel="View full hierarchy" className="mt-6" testId="home-team-hierarchy">
            <p className="mt-3 text-sm text-slate-500">{directReports > 0 ? `${directReports} direct reports. Open the full hierarchy to see everyone below each manager.` : "Your project Heads and the resources assigned under each Head."}</p>
            <div className="mt-4 space-y-4">{managedTeamViews.map(view => view && <ProjectTeamHierarchy key={view.project.id} view={view} />)}</div>
         </SectionCard>}

         <div className={`mt-6 grid gap-6 ${SCORING_ENABLED ? "lg:grid-cols-2" : ""}`}>
            <SectionCard title="Leave & availability" icon="calendar" href="/leave" linkLabel="Manage leave" testId="home-availability">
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

            {SCORING_ENABLED && <SectionCard title="Performance" icon="chart" href="/me" linkLabel="My scorecard" testId="home-performance">
               {home.performance.status === "UNAVAILABLE" ? unavailable(home.performance.reason) : (
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                     <li className="flex items-center justify-between gap-3"><span>Current period</span><strong className="text-ink">{home.performance.data.periodLabel ?? "none open"}</strong></li>
                     <li className="flex items-center justify-between gap-3"><span>My review this period</span><strong className="text-ink">{home.performance.data.myReviewStatus ? home.performance.data.myReviewStatus.toLowerCase() : "not scored yet"}</strong></li>
                     <li className="flex items-center justify-between gap-3"><span>Latest approved score</span><strong className="text-ink">{home.performance.data.latestScorePercent === null ? "—" : `${home.performance.data.latestScorePercent}%`}</strong></li>
                  </ul>
               )}
            </SectionCard>}
         </div>

         {home.responsibilities.status === "AVAILABLE" && (home.responsibilities.data.scoringDue !== null || home.responsibilities.data.leaveApprovalsWaiting > 0 || home.responsibilities.data.performanceApprovalsWaiting > 0 || home.responsibilities.data.managedProjects.length > 0) && (
            <SectionCard title="My responsibilities" icon="check" className="mt-6" testId="home-responsibilities">
                  <ul className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
                     {SCORING_ENABLED && home.responsibilities.data.scoringDue !== null && <li>Reviews to score: <Link href="/team" className="font-semibold text-sky-700">{home.responsibilities.data.scoringDue}</Link></li>}
                     {SCORING_ENABLED && home.responsibilities.data.performanceApprovalsWaiting > 0 && <li>Reviews awaiting my approval: <Link href="/approvals" className="font-semibold text-sky-700">{home.responsibilities.data.performanceApprovalsWaiting}</Link></li>}
                     {home.responsibilities.data.leaveApprovalsWaiting > 0 && <li>Leave requests awaiting my decision: <Link href="/leave/approvals" className="font-semibold text-sky-700">{home.responsibilities.data.leaveApprovalsWaiting}</Link></li>}
                     {home.responsibilities.data.managedProjects.map((project) => (
                        <li key={project.projectId} className="rounded-xl border border-slate-200 p-3">
                           <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{project.name}</span><Badge variant={project.state === "READY" ? "success" : "danger"}>{project.state === "READY" ? "Ready" : "Needs attention"}</Badge></div>
                              <Link href={`/resources/my-projects/${project.projectId}`} aria-label={`View project ${project.name}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white no-underline transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><NavIcon id="reports" className="h-4 w-4" />View project</Link>
                           </div>
                           {project.blockers.length > 0 && <p className="mt-2 text-xs leading-5 text-slate-500">{project.blockers.join(" ")}</p>}
                        </li>
                     ))}
                  </ul>
            </SectionCard>
         )}
         {home.responsibilities.status === "UNAVAILABLE" && <div className="mt-6">{unavailable(home.responsibilities.reason)}</div>}
      </div>
   );
}
