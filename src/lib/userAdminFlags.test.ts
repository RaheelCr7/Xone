import { describe, expect, it } from "vitest";
import { attentionFlags } from "./userAdminFlags";

const base = { isActive: true, isSuspended: false, isTopOfHierarchy: false, reportsToId: 5, departmentId: 3, currentProjectCount: 0 };

describe("attentionFlags notOnProject", () => {
  it("flags a live person with no project by default", () => {
    expect(attentionFlags(base).notOnProject).toBe(true);
  });

  it("flags them when their unit expects a project", () => {
    expect(attentionFlags({ ...base, requiresProject: true }).notOnProject).toBe(true);
  });

  it("does not flag someone outside Project Delivery", () => {
    expect(attentionFlags({ ...base, requiresProject: false }).notOnProject).toBe(false);
  });

  it("does not flag anyone who is on a project", () => {
    expect(attentionFlags({ ...base, currentProjectCount: 2 }).notOnProject).toBe(false);
  });

  it("still flags a missing manager for someone who needs no project", () => {
    expect(attentionFlags({ ...base, requiresProject: false, reportsToId: null }).noReportingLine).toBe(true);
  });
});
