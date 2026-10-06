import Link from "next/link";
import type { ReactNode } from "react";
import type { Management360Result } from "@/lib/insights/management360";
import type { OperationsSnapshot } from "@/lib/insights/operationsSnapshot";
import { departmentRows, heroHeadline, needsYouItems, roleRows, scoreSegments, teamLeadRows } from "@/lib/management360View";
import Management360Groups, { type GroupTab } from "@/components/Management360Groups";

const CARD = "rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)]";
const CARD_LINK = `${CARD} block transition hover:-translate-y-0.5`;

function count(value: number | null): ReactNode {
   return value === null ? <span className="text-base text-slate-400">Unavailable</span> : value;
}

export default function Management360View({
   data,
   operations,
   dangerThresholdPercent,
   showRoles,
}: {
   data: Management360Result;
   operations: OperationsSnapshot;
   dangerThresholdPercent: number;
   showRoles: boolean;
}) {
   const { summary, departmentBreakdown, roleBreakdown, teamLeadComparison, availability } = data;
   const { workforce, performance, demand } = summary;
   const resourcesAvailable = availability.resource.status === "AVAILABLE";
   const scoresAvailable = availability.performance.status === "AVAILABLE";
   const options = { dangerThresholdPercent, resourcesAvailable, scoresAvailable };

   const needsYou = needsYouItems(summary);
   const segments = scoreSegments(performance);
   const tabs: GroupTab[] = [{ key: "dept", label: "Departments", rows: departmentRows(departmentBreakdown, options) }];
   if (showRoles) tabs.push({ key: "role", label: "Roles", rows: roleRows(roleBreakdown, options) });
   tabs.push({ key: "tl", label: "Team leads", rows: teamLeadRows(teamLeadComparison, options) });

   const unavailable = [
      ...Object.values(availability).flatMap((result) => (result.status === "UNAVAILABLE" ? [result.reason] : [])),
      ...[operations.shared, operations.leave, operations.readiness].flatMap((part) => (part.status === "UNAVAILABLE" ? [part.reason] : [])),
   ];
   const anyMissing = unavailable.length > 0;

   const heroSummary = [
      performance.orgKpiAverage !== null ? `${performance.orgKpiAverage}% average score` : null,
      demand.openRequests !== null ? `${demand.openRequests} open request${demand.openRequests === 1 ? "" : "s"}` : null,
   ].filter(Boolean).join(", ");

   const ops = {
      shared: operations.shared.status === "AVAILABLE" ? operations.shared.data.shared : null,
      onLeave: operations.leave.status === "AVAILABLE" ? operations.leave.data.onLeaveToday : null,
      blocked: operations.readiness.status === "AVAILABLE" ? operations.readiness.data.blocked : null,
      projects: operations.readiness.status === "AVAILABLE" ? operations.readiness.data.projects : null,
      noLead: operations.readiness.status === "AVAILABLE" ? operations.readiness.data.missingTeamLeadAssignments : null,
   };

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-ink">Management 360</h1>
         <p className="mt-1 text-sm text-slate-500">How your people, their work and their scores are doing today.</p>

         {anyMissing && (
            <div role="status" data-testid="m360-unavailable" className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
               <p className="font-medium">Some numbers could not be loaded and are marked Unavailable, not zero.</p>
               <ul className="mt-1 list-disc pl-5">
                  {unavailable.map((reason, i) => (
                     <li key={i}>{reason}</li>
                  ))}
               </ul>
            </div>
         )}

         <section aria-label="Resources" data-testid="m360-resources" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Link href="/resources" className="col-span-2 rounded-2xl bg-ink p-4 text-surface shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 md:col-span-1">
               <p className="text-sm opacity-75">Total resources</p>
               <p data-testid="m360-total" className="mt-1 text-3xl font-bold">{summary.workforce.totalResources}</p>
               <p className="text-xs opacity-75">active people</p>
            </Link>
            <ResourceTile href="/resources?status=FULLY_ALLOCATED" dot="bg-primary" label="Fully booked" value={workforce.fullyAllocated} testId="m360-booked" />
            <ResourceTile href="/resources?status=PARTIALLY_AVAILABLE" dot="bg-sky-300" label="Some room" value={workforce.partiallyAvailable} testId="m360-room" />
            <ResourceTile href="/resources/bench" dot="bg-slate-400" label="Free (bench)" value={workforce.bench} testId="m360-free" />
            <ResourceTile href="/resources?status=OVERALLOCATED" dot="bg-rose-500" label="Overloaded" value={workforce.overallocated} testId="m360-overloaded" danger />
         </section>

         <div
            data-testid="m360-hero"
            className={`mt-4 rounded-2xl px-5 py-4 ${needsYou.length > 0 ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}
         >
            <p className="text-lg font-semibold">{heroHeadline(needsYou.length)}</p>
            <p className="text-sm">
               {anyMissing ? "Some numbers are unavailable, so this may be incomplete." : needsYou.length > 0 ? "Everything else looks healthy." : "Everything looks healthy."}
               {heroSummary ? ` ${heroSummary}.` : ""}
            </p>
         </div>

         {needsYou.length > 0 && (
            <ul data-testid="m360-needs-you" className="mt-2 space-y-2">
               {needsYou.map((item) => (
                  <li key={item.key}>
                     <Link href={item.href} className={`${CARD} flex items-center gap-3 py-3 transition hover:-translate-y-0.5`}>
                        <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-full font-semibold ${item.tone === "bad" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{item.count}</span>
                        <span className="min-w-0 flex-1">
                           <span className="block font-medium text-ink">{item.title}</span>
                           <span className="text-sm text-slate-500">{item.subtitle}</span>
                        </span>
                        <span className="flex-none text-sm font-medium text-primary">{item.action} &rsaquo;</span>
                     </Link>
                  </li>
               ))}
            </ul>
         )}

         <h2 className="mt-8 text-lg font-semibold text-ink">At a glance</h2>
         <div data-testid="management-operations" className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            <Link href="/analytics/workforce-performance" className={CARD_LINK}>
               <p className="text-xs text-slate-500">Scores</p>
               <p className="mt-1 text-xl font-semibold text-ink">
                  {!scoresAvailable ? "Unavailable" : performance.orgKpiAverage === null ? "No scores yet" : `${performance.orgKpiAverage}% average`}
               </p>
               {segments && (
                  <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                     <span className="bg-emerald-500" style={{ width: `${segments.onTrack}%` }} />
                     <span className="bg-amber-500" style={{ width: `${segments.caution}%` }} />
                     <span className="bg-rose-500" style={{ width: `${segments.review}%` }} />
                  </div>
               )}
               {scoresAvailable && (
                  <>
                     <p className="mt-2 text-sm text-slate-500">
                        {performance.onTrack} on track &middot; {performance.caution} caution &middot; {performance.reviewTriggered} need review
                     </p>
                     <p className="text-sm text-slate-500">{performance.missingReviews} {performance.missingReviews === 1 ? "has" : "have"} no score yet</p>
                  </>
               )}
            </Link>

            <Link href="/admin/resource-demand" className={CARD_LINK}>
               <p className="text-xs text-slate-500">Requests for people</p>
               <p className="mt-1 text-xl font-semibold text-ink" data-testid="m360-open-requests">
                  {demand.openRequests === null ? "Unavailable" : `${demand.openRequests} open`}
               </p>
               {demand.openRequests !== null && (
                  <p className="mt-2 text-sm text-slate-500">
                     {demand.criticalRequests} urgent &middot; {demand.unmetDemand} {demand.unmetDemand === 1 ? "person" : "people"} still needed
                  </p>
               )}
            </Link>

            <Link href="/admin/resource-forecast" className={CARD_LINK}>
               <p className="text-xs text-slate-500">Coming up</p>
               <p className="mt-1 text-xl font-semibold text-ink" data-testid="m360-releases">
                  {workforce.upcomingReleases === null ? "Unavailable" : `${workforce.upcomingReleases} finishing within 30 days`}
               </p>
               <p className="mt-2 text-sm text-slate-500">
                  On leave today: <span data-testid="ops-on-leave">{ops.onLeave ?? "Unavailable"}</span> &middot; Shared across projects: <span data-testid="ops-shared">{ops.shared ?? "Unavailable"}</span>
               </p>
               <p className="text-sm text-slate-500">
                  Projects blocked: <span data-testid="ops-blocked">{ops.blocked ?? "Unavailable"}</span>
                  {ops.projects !== null ? ` of ${ops.projects}` : ""}
                  {ops.noLead ? <> &middot; <span data-testid="ops-missing-tl">{ops.noLead}</span> assignments without a Team Lead</> : null}
               </p>
            </Link>
         </div>
         {ops.blocked !== null && ops.blocked > 0 && (
            <p className="mt-2 text-sm">
               <Link href="/admin/project-readiness" className="font-medium text-primary">See which projects are blocked &rsaquo;</Link>
            </p>
         )}

         <Management360Groups tabs={tabs} />
      </div>
   );
}

function ResourceTile({ href, dot, label, value, testId, danger = false }: { href: string; dot: string; label: string; value: number | null; testId: string; danger?: boolean }) {
   return (
      <Link href={href} className={`${CARD_LINK}`}>
         <p className="flex items-center gap-1.5 text-sm text-slate-500">
            <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
            {label}
         </p>
         <p data-testid={testId} className={`mt-1 text-3xl font-bold ${danger && value ? "text-rose-600" : "text-ink"}`}>{count(value)}</p>
      </Link>
   );
}
