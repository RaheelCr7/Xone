import { describe, expect, it } from "vitest";
import { resolveProjectScope } from "@/lib/projectScopeCore";

const input = (over: Partial<Parameters<typeof resolveProjectScope>[0]>) => ({
  isSuperAdmin: false,
  hasOrgWideDefault: false,
  overrideProjectIds: null,
  ledOrAssignedProjectIds: [],
  ...over,
});

describe("resolveProjectScope", () => {
  it("Super Admin is always unrestricted, regardless of everything else", () => {
    expect(resolveProjectScope(input({ isSuperAdmin: true, overrideProjectIds: [1], ledOrAssignedProjectIds: [2] }))).toBeNull();
  });

  it("org-wide-default viewer with no override stays unrestricted", () => {
    expect(resolveProjectScope(input({ hasOrgWideDefault: true, overrideProjectIds: null }))).toBeNull();
  });

  it("org-wide-default viewer with an override is restricted to exactly that set", () => {
    expect(resolveProjectScope(input({ hasOrgWideDefault: true, overrideProjectIds: [3, 4] }))).toEqual([3, 4]);
  });

  it("org-wide-default viewer with an empty override array is restricted to nothing", () => {
    expect(resolveProjectScope(input({ hasOrgWideDefault: true, overrideProjectIds: [] }))).toEqual([]);
  });

  it("non-org-wide viewer is scoped to their led/assigned projects, ignoring any override", () => {
    expect(resolveProjectScope(input({ hasOrgWideDefault: false, overrideProjectIds: [99], ledOrAssignedProjectIds: [5, 6] }))).toEqual([5, 6]);
  });

  it("non-org-wide viewer with nothing led/assigned gets an empty scope, not unrestricted", () => {
    expect(resolveProjectScope(input({ hasOrgWideDefault: false, ledOrAssignedProjectIds: [] }))).toEqual([]);
  });
});
