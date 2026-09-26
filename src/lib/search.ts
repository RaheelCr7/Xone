/**
 * Global search. Every result set is limited to what the person may already open:
 *  - people: their Resource scope (themselves, reports, owned resources; everyone for organization viewers)
 *  - projects: projects they are assigned to, lead or manage; every project for organization viewers
 *  - requests: their own; every request for request managers
 * Nothing here reads leave reasons, scores or any private field.
 */
import "server-only";
import { disciplineLabel } from "@/lib/discipline";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { hasCapability, isSuperAdmin } from "@/lib/auth";
import { getResourceScope } from "@/lib/authorization";
import { getMyProjects } from "@/lib/projectAccess";

export interface SearchResults {
   query: string;
   people: { id: number; name: string; detail: string; href: string }[];
   projects: { id: number; name: string; detail: string; href: string }[];
   requests: { id: number; name: string; detail: string; href: string }[];
}

const LIMIT = 8;
export const normalizeQuery = (raw: string | undefined): string => (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 60);

export async function searchEverything(actor: UserWithRole, raw: string | undefined): Promise<SearchResults> {
   const query = normalizeQuery(raw);
   const empty: SearchResults = { query, people: [], projects: [], requests: [] };
   if (query.length < 2) return empty;

   const orgProjects = isSuperAdmin(actor) || hasCapability(actor, "canViewProjects") || hasCapability(actor, "canViewAllResources");
   const manageRequests = isSuperAdmin(actor) || hasCapability(actor, "canViewAllRequests") || hasCapability(actor, "canManageRequests");
   const [scope, myProjects] = await Promise.all([getResourceScope(actor), orgProjects ? Promise.resolve([]) : getMyProjects(actor)]);
   const wantsAll = isSuperAdmin(actor) || hasCapability(actor, "canViewAllResources");

   const [people, projects, requests] = await Promise.all([
      prisma.user.findMany({
         where: { isActive: true, ...(wantsAll ? {} : { id: { in: scope } }), OR: [{ fullName: { contains: query } }, { username: { contains: query } }] },
         select: { id: true, fullName: true, discipline: true, role: { select: { name: true } }, department: { select: { name: true } } },
         orderBy: { fullName: "asc" }, take: LIMIT,
      }),
      prisma.project.findMany({
         where: { ...(orgProjects ? {} : { id: { in: myProjects.map((project) => project.projectId) } }), OR: [{ name: { contains: query } }, { projectCode: { contains: query } }, { clientName: { contains: query } }] },
         select: { id: true, name: true, projectCode: true, status: true }, orderBy: { name: "asc" }, take: LIMIT,
      }),
      prisma.resourceRequest.findMany({
         where: { ...(manageRequests ? {} : { requestedByUserId: actor.id }), OR: [{ project: { name: { contains: query } } }, { requestedProjectRole: { contains: query } }, ...(Number.isInteger(Number(query)) ? [{ id: Number(query) }] : [])] },
         select: { id: true, status: true, requestedProjectRole: true, project: { select: { name: true } } }, orderBy: { id: "desc" }, take: LIMIT,
      }),
   ]);
   return {
      query,
      people: people.map((person) => ({ id: person.id, name: person.fullName, detail: [person.role?.name, disciplineLabel(person.discipline), person.department?.name].filter(Boolean).join(" · "), href: `/resources/${person.id}` })),
      projects: projects.map((project) => ({ id: project.id, name: project.name, detail: `${project.projectCode} · ${project.status.replace(/_/g, " ").toLowerCase()}`, href: `/resources/my-projects/${project.id}` })),
      requests: requests.map((request) => ({ id: request.id, name: `Request #${request.id} — ${request.project?.name ?? "project"}`, detail: `${request.requestedProjectRole ?? "resource"} · ${request.status.replace(/_/g, " ").toLowerCase()}`, href: manageRequests ? `/admin/resource-demand/${request.id}` : `/resources/requests/${request.id}` })),
   };
}
