// Pure, relationship-based project visibility rules (no Prisma / server-only).
// Visibility is derived from the viewer's relationship to a project plus the
// existing capabilities; Resource *mutation* authority is a separate concern
// and stays capability-based (canAssignResources, canEditAssignment, ...).

export interface ViewerRelationship {
   userId: number;
   /** canViewAllResources / canViewProjects / Super Admin: organization-wide read visibility. */
   hasOrganizationView: boolean;
   isDevelopmentManager: boolean;
   /** Ids of the active project teams this viewer leads. */
   ledTeamIds: number[];
}

export interface ProjectViewScope {
   /** Whole project: every Team Lead, every resource, every future assignment. */
   fullProject: boolean;
   /** Only resources owned by this viewer as Team Lead (plus their own row). */
   teamScope: boolean;
   /** Only the viewer's own assignment rows. */
   selfOnly: boolean;
}

export function computeProjectViewScope(rel: ViewerRelationship, viewerIsAssigned: boolean): ProjectViewScope | null {
   if (rel.hasOrganizationView || rel.isDevelopmentManager) return { fullProject: true, teamScope: false, selfOnly: false };
   if (rel.ledTeamIds.length > 0) return { fullProject: false, teamScope: true, selfOnly: false };
   if (viewerIsAssigned) return { fullProject: false, teamScope: false, selfOnly: true };
   return null;
}

export interface ScopedAssignmentRow {
   userId: number;
   projectTeamId: number | null;
   teamLeadUserId: number | null;
}

export function assignmentVisibleToViewer(row: ScopedAssignmentRow, rel: ViewerRelationship, scope: ProjectViewScope): boolean {
   if (scope.fullProject) return true;
   if (row.userId === rel.userId) return true;
   if (!scope.teamScope) return false;
   if (row.teamLeadUserId !== null) return row.teamLeadUserId === rel.userId;
   // Legacy assignment without a Team Lead snapshot: fall back to its project team.
   return row.projectTeamId !== null && rel.ledTeamIds.includes(row.projectTeamId);
}
