import { withAutomaticRelations } from "@/lib/resource/automaticAllocationServer";
/**
 * Project Reference Public Contract
 * © 2026 Xpert Digital — XD Resource Portal public API for the Project domain.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Project Reference Public Contract
 *
 * Projects are a shared foundation entity. This is the authorized public
 * interface for project reference data.
 *
 * Module: PROJECT (Foundation)
 * Owner: Project Foundation (expandable by future Projects module)
 * Consumers: Resource Management, AI, Finance, Engineering, Future Modules
 */

import "server-only";
import { prisma } from "@/lib/prisma";

// ─── Public Types ───

export interface ProjectReference {
   projectId: number;
   projectCode: string;
   name: string;
   clientName: string | null;
   status: string;
   startDate: Date | null;
   expectedEndDate: Date | null;
   projectManagerName: string | null;
   deliveryManagerName: string | null;
}

// ─── Public Functions ───

/**
 * Get a project reference by ID.
 * Used by: Resource Management, AI, Finance, Engineering
 */
export async function getProjectReference(projectId: number): Promise<ProjectReference | null> {
   const project = await withAutomaticRelations(await prisma.project.findUnique({
      where: { id: projectId },
      include: {
         projectManager: { select: { fullName: true } },
         deliveryManager: { select: { fullName: true } },
      },
   }));

   if (!project) return null;

   return {
      projectId: project.id,
      projectCode: project.projectCode,
      name: project.name,
      clientName: project.clientName,
      status: project.status,
      startDate: project.startDate,
      expectedEndDate: project.expectedEndDate,
      projectManagerName: project.projectManager?.fullName ?? null,
      deliveryManagerName: project.deliveryManager?.fullName ?? null,
   };
}

/**
 * Search project references.
 * Used by: AI, Resource Management
 */
export async function searchProjectReferences(params?: {
   name?: string;
   status?: string;
   clientName?: string;
}): Promise<ProjectReference[]> {
   const projects = await withAutomaticRelations(await prisma.project.findMany({
      where: {
         ...(params?.name ? { name: { contains: params.name } } : {}),
         ...(params?.status ? { status: params.status as any } : {}),
         ...(params?.clientName ? { clientName: { contains: params.clientName } } : {}),
      },
      include: {
         projectManager: { select: { fullName: true } },
         deliveryManager: { select: { fullName: true } },
      },
      orderBy: { name: "asc" },
   }));

   return projects.map((p) => ({
      projectId: p.id,
      projectCode: p.projectCode,
      name: p.name,
      clientName: p.clientName,
      status: p.status,
      startDate: p.startDate,
      expectedEndDate: p.expectedEndDate,
      projectManagerName: p.projectManager?.fullName ?? null,
      deliveryManagerName: p.deliveryManager?.fullName ?? null,
   }));
}

/**
 * Get projects a user is assigned to.
 * Used by: AI, Resource 360, Insights
 */
export async function getProjectsForUser(userId: number): Promise<{
   projectId: number;
   projectName: string;
   projectCode: string;
   allocationPercentage: number;
   status: string;
}[]> {
   const assignments = await withAutomaticRelations(await prisma.projectResourceAssignment.findMany({
      where: { userId, status: { notIn: ["CANCELLED", "RELEASED"] } },
      include: { project: { select: { id: true, name: true, projectCode: true } } },
   }));

   return assignments.map((a) => ({
      projectId: a.projectId,
      projectName: a.project.name,
      projectCode: a.project.projectCode,
      allocationPercentage: a.allocationPercentage,
      status: a.status,
   }));
}
