import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, type UserWithRole } from "@/lib/auth";
import Nav from "@/components/Nav";
import type { SidebarGroup } from "@/components/SidebarShell";

vi.mock("@/lib/auth", () => ({
   getCurrentUser: vi.fn(),
   isSuperAdmin: vi.fn((user: UserWithRole) => user.isSuperAdmin === true),
   hasCapability: vi.fn((user: UserWithRole, capability: string) => user.isSuperAdmin === true || user.adminRole?.[capability as keyof NonNullable<UserWithRole["adminRole"]>] === true),
}));
vi.mock("@/app/actions", () => ({ logoutAction: vi.fn() }));

function user(capabilities: Record<string, boolean> = {}, options: { top?: boolean; superAdmin?: boolean } = {}) {
   return {
      id: 1, fullName: "Example", isSuperAdmin: options.superAdmin ?? false,
      role: { name: "Employee", isTopOfHierarchy: options.top ?? false },
      adminRole: Object.keys(capabilities).length > 0 ? capabilities : null,
   } as unknown as UserWithRole;
}

async function links(persona: UserWithRole) {
   vi.mocked(getCurrentUser).mockResolvedValue(persona);
   const element = await Nav({ children: null }) as ReactElement<{ groups: SidebarGroup[] }>;
   return new Set(element.props.groups.flatMap((group) => group.items.map((item) => item.href)));
}

describe("P3C persona navigation", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.user.count).mockResolvedValue(2);
      vi.mocked(prisma.weeklyScore.count).mockResolvedValue(0);
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.concern.count).mockResolvedValue(0);
      vi.mocked(prisma.notification.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.notification.count).mockResolvedValue(0);
      vi.mocked(prisma.projectResourceAssignment.count).mockResolvedValue(0);
      vi.mocked(prisma.leaveRequest.count).mockResolvedValue(0);
   });

   it("gives an employee their Performance, assignment, and Attention routes", async () => {
      const paths = await links(user());
      for (const route of ["/performance/360/1", "/resources/1", "/attention", "/me"]) expect(paths.has(route)).toBe(true);
      expect(paths.has("/analytics")).toBe(false);
   });

   it("gives a team lead scoring, requests, and Team Lead 360", async () => {
      const paths = await links(user({ canViewResources: true, canCreateRequest: true }));
      for (const route of ["/team", "/team/360", "/resources/requests", "/attention"]) expect(paths.has(route)).toBe(true);
   });

   it("gives a resource manager the matching resource routes", async () => {
      const paths = await links(user({ canViewResources: true, canViewBench: true, canViewForecast: true, canViewAllRequests: true, canManageSkills: true }));
      for (const route of ["/admin/resource-management", "/resources", "/resources/bench", "/admin/resource-demand", "/admin/resource-forecast", "/admin/skills", "/attention"]) expect(paths.has(route)).toBe(true);
   });

   it("gives a performance manager reviews, templates, calibration, and analytics", async () => {
      const paths = await links(user({ canViewPerformanceSummary: true, canManagePerformance: true, canManageStaffRoles: true }));
      for (const route of ["/analytics", "/approvals", "/admin/roles", "/admin/kpis", "/performance/calibration", "/attention"]) expect(paths.has(route)).toBe(true);
   });

   it("gives management the guarded 360 and cross-module routes", async () => {
      const paths = await links(user({ canViewPerformanceSummary: true, canManagePerformance: true, canViewForecast: true, canViewCapacity: true, canViewResources: true }));
      for (const route of ["/admin/management-360", "/analytics", "/analytics/workforce-performance", "/attention"]) expect(paths.has(route)).toBe(true);
   });

   it("keeps optional count failures from removing the authenticated navigation", async () => {
      vi.mocked(prisma.weeklyScore.count).mockRejectedValue(new Error("Approvals unavailable"));
      const paths = await links(user({ canViewResources: true }));
      expect(paths.has("/attention")).toBe(true);
      expect(paths.has("/resources")).toBe(true);
   });

   it("F3: everyone gets My Leave and Team leave; Leave Approvals appears only for an approver with waiting requests; Leave types is capability-gated", async () => {
      let paths = await links(user());
      expect(paths.has("/leave")).toBe(true);
      expect(paths.has("/leave/team")).toBe(true);
      expect(paths.has("/leave/approvals")).toBe(false);
      expect(paths.has("/admin/leave-types")).toBe(false);
      vi.mocked(prisma.leaveRequest.count).mockResolvedValue(2);
      paths = await links(user({ canManageLeaveTypes: true }));
      expect(paths.has("/leave/approvals")).toBe(true);
      expect(paths.has("/admin/leave-types")).toBe(true);
   });
});
