export interface AttentionInput {
  isActive: boolean;
  isSuspended: boolean;
  isTopOfHierarchy: boolean;
  reportsToId: number | null;
  departmentId: number | null;
  currentProjectCount: number;
  /** False for people outside the Project Delivery unit: no project is normal for them. Defaults to true. */
  requiresProject?: boolean;
}

export interface AttentionFlags {
  noReportingLine: boolean;
  noDepartment: boolean;
  notOnProject: boolean;
}

/** Gaps an admin should fix. Top-of-hierarchy roles legitimately have no manager, so they are never flagged for it. */
export function attentionFlags(user: AttentionInput): AttentionFlags {
  const live = user.isActive && !user.isSuspended;
  return {
    noReportingLine: live && !user.isTopOfHierarchy && user.reportsToId === null,
    noDepartment: live && user.departmentId === null,
    notOnProject: live && (user.requiresProject ?? true) && user.currentProjectCount === 0,
  };
}

export function needsAttention(flags: AttentionFlags): boolean {
  return flags.noReportingLine || flags.noDepartment || flags.notOnProject;
}
