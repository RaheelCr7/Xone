import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getMyProjects } from "@/lib/projectAccess";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";

const STATUS_LABEL: Record<string, string> = {
   PLANNED: "Planned",
   ACTIVE: "Active",
   RELEASE_SCHEDULED: "Release Scheduled",
   RELEASED: "Released",
};

const RELATION_LABEL = { RESOURCE: "Resource", TEAM_LEAD: "Team Lead", DEVELOPMENT_MANAGER: "Development Manager" } as const;

export default async function MyProjectsPage() {
   const user = await requireUser();
   const projects = await getMyProjects(user);

   return (
      <div className="mx-auto max-w-6xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">My projects</h1>
         <p className="mt-1 text-sm text-slate-500">Projects you are assigned to, lead, or manage as Development Manager.</p>

         {projects.length === 0 && (
            <Card className="mt-6"><p className="text-sm text-slate-500">You have no project assignments right now.</p></Card>
         )}

         {projects.map((project) => (
            <Card key={project.projectId} className="mt-6 p-0">
               <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
                  <div>
                     <Link href={`/resources/my-projects/${project.projectId}`} className="text-lg font-semibold text-sky-700 hover:text-sky-900">{project.name}</Link>
                     <p className="text-xs text-slate-400"><span className="font-mono">{project.projectCode}</span> &middot; Development Manager: <span data-testid="my-project-dm">{project.developmentManagerName ?? "—"}</span></p>
                  </div>
                  <div className="flex gap-2">
                     {project.relations.map((relation) => <Badge key={relation} variant="neutral">{RELATION_LABEL[relation]}</Badge>)}
                  </div>
               </div>
               {project.myAssignments.length > 0 && (
                  <div className="overflow-x-auto">
                     <table className="mt-3 w-full text-left text-sm">
                        <thead className="border-b border-slate-100 text-xs uppercase text-slate-400">
                           <tr>
                              <th className="px-5 py-3">Team Lead</th>
                              <th className="px-5 py-3">Role</th>
                              <th className="px-5 py-3 text-center">My allocation</th>
                              <th className="px-5 py-3">Start</th>
                              <th className="px-5 py-3">Planned release</th>
                              <th className="px-5 py-3">Status</th>
                           </tr>
                        </thead>
                        <tbody>
                           {project.myAssignments.map((assignment) => (
                              <tr key={assignment.assignmentId} className="border-b border-slate-50 last:border-0">
                                 <td className="px-5 py-3 text-slate-600" data-testid="my-project-tl">{assignment.teamLeadName ?? "—"}</td>
                                 <td className="px-5 py-3 text-slate-500">{assignment.projectRole ?? "—"}</td>
                                 <td className="px-5 py-3 text-center font-medium text-[#16213e]">{assignment.allocationPercentage}%</td>
                                 <td className="px-5 py-3 text-slate-500">{assignment.startDate.toLocaleDateString()}</td>
                                 <td className="px-5 py-3 text-slate-500">{assignment.plannedReleaseDate ? assignment.plannedReleaseDate.toLocaleDateString() : "—"}</td>
                                 <td className="px-5 py-3"><Badge variant={assignment.status === "ACTIVE" ? "success" : "neutral"}>{STATUS_LABEL[assignment.status] ?? assignment.status}</Badge></td>
                              </tr>
                           ))}
                        </tbody>
                     </table>
                  </div>
               )}
               <div className="h-4" />
            </Card>
         ))}
      </div>
   );
}
