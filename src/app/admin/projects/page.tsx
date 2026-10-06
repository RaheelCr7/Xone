import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getAllProjects, PROJECT_STATUS_LABEL } from "@/lib/resourceProjects";
import { projectHealth, projectTimeline } from "@/lib/projectHealth";
import ProjectsList, { type ProjectCardData } from "@/components/ProjectsList";
import NoAccess from "@/components/NoAccess";
import PageHeader from "@/components/screen/PageHeader";
import { getUnitOptions } from "@/lib/units";

export default async function ProjectsPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string; saved?: string }>;
}) {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewProjects") || hasCapability(user, "canCreateProjects");
   if (!canView) return <NoAccess />;

   const { error, saved } = await searchParams;
   const [projects, units] = await Promise.all([getAllProjects(), getUnitOptions()]);
   const now = new Date();
   const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "no date");
   const cards: ProjectCardData[] = projects.map((p) => {
      const { group, reasons } = projectHealth(
         { status: p.status, startDate: p.startDate, expectedEndDate: p.expectedEndDate, hasDevelopmentManager: p.developmentManagerName !== null, teamLeadCount: p.teamLeadCount },
         now,
      );
      const { percent, note } = projectTimeline(p.startDate, p.expectedEndDate, now);
      return {
         id: p.id,
         code: p.projectCode,
         name: p.name,
         client: p.clientName,
         status: p.status,
         statusLabel: PROJECT_STATUS_LABEL[p.status] ?? p.status,
         dm: p.developmentManagerName,
         pm: p.pmName,
         teamLeadCount: p.teamLeadCount,
         people: p.currentPeople,
         unitId: p.unitId,
         unitName: p.unitName,
         unitTone: p.unitTone,
         allocatedPercent: p.allocatedPercent,
         dates: `${fmt(p.startDate)} to ${fmt(p.expectedEndDate)}`,
         percent,
         note,
         group,
         reasons,
      };
   });

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <PageHeader title="Projects" subtitle="Who is on each project, and which ones need you.">
            {hasCapability(user, "canCreateProjects") && (
               <Link
                  href="/admin/projects/new"
                  className="inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-on-primary shadow-sm transition hover:bg-primary-hover"
               >
                  + New project
               </Link>
            )}
         </PageHeader>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {saved && (
            <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Project saved.</div>
         )}

         <ProjectsList projects={cards} units={units} />
      </div>
   );
}
