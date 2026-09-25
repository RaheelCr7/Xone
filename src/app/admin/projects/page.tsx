import Link from "next/link";
import { requireUser, hasCapability } from "@/lib/auth";
import { getAllProjects } from "@/lib/resourceProjects";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
   PLANNED: "neutral",
   ACTIVE: "success",
   ON_HOLD: "warning",
   COMPLETED: "neutral",
   CANCELLED: "danger",
};

const STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   ON_HOLD: "On Hold",
   COMPLETED: "Completed",
   CANCELLED: "Cancelled",
};

export default async function ProjectsPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string; saved?: string }>;
}) {
   const user = await requireUser();
   const canView = hasCapability(user, "canViewProjects") || hasCapability(user, "canCreateProjects");
   if (!canView) return <div className="p-8 text-slate-500">You do not have access to this page.</div>;

   const { error, saved } = await searchParams;
   const projects = await getAllProjects();

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
               <h1 className="text-3xl font-bold text-[#16213e]">Projects</h1>
               <p className="mt-1 text-sm text-slate-500">
                  Manage client projects and their resource assignments.
               </p>
            </div>
            {hasCapability(user, "canCreateProjects") && (
               <Link
                  href="/admin/projects/new"
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
               >
                  New project
               </Link>
            )}
         </div>

         {error && <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
         {saved && (
            <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Project saved.</div>
         )}

         <Card className="mt-6 overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
               <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <tr>
                     <th className="px-5 py-3">Code</th>
                     <th className="px-5 py-3">Project</th>
                     <th className="px-5 py-3">Client</th>
                     <th className="px-5 py-3">Development Manager</th>
                     <th className="px-5 py-3 text-center">Team Leads</th>
                     <th className="px-5 py-3">PM</th>
                     <th className="px-5 py-3 text-center">Resources</th>
                     <th className="px-5 py-3">Start</th>
                     <th className="px-5 py-3">End</th>
                     <th className="px-5 py-3">Status</th>
                  </tr>
               </thead>
               <tbody>
                  {projects.map((project) => (
                     <tr key={project.id} className="border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono text-xs text-slate-500">{project.projectCode}</td>
                        <td className="px-5 py-3">
                           <Link href={`/admin/projects/${project.id}`} className="font-medium text-sky-600 hover:text-sky-800">
                              {project.name}
                           </Link>
                        </td>
                        <td className="px-5 py-3 text-slate-500">{project.clientName ?? "—"}</td>
                        <td className="px-5 py-3 text-slate-500">{project.developmentManagerName ?? "—"}</td>
                        <td className="px-5 py-3 text-center text-slate-500">{project.teamLeadCount}</td>
                        <td className="px-5 py-3 text-slate-500">{project.pmName ?? "—"}</td>
                        <td className="px-5 py-3 text-center text-slate-500">{project.resourceCount}</td>
                        <td className="px-5 py-3 text-slate-500">
                           {project.startDate ? project.startDate.toLocaleDateString() : "—"}
                        </td>
                        <td className="px-5 py-3 text-slate-500">
                           {project.expectedEndDate ? project.expectedEndDate.toLocaleDateString() : "—"}
                        </td>
                        <td className="px-5 py-3">
                           <Badge variant={STATUS_VARIANT[project.status] ?? "neutral"}>
                              {STATUS_LABEL[project.status] ?? project.status}
                           </Badge>
                        </td>
                     </tr>
                  ))}
                  {projects.length === 0 && (
                     <tr>
                        <td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-400">
                           No projects yet. Create a project, then set its Development Manager and Team Leads.
                        </td>
                     </tr>
                  )}
               </tbody>
            </table>
         </Card>
      </div>
   );
}
