import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, type UserWithRole } from "@/lib/auth";
import Nav from "@/components/Nav";
import type { SidebarGroup } from "@/components/SidebarShell";

vi.mock("@/lib/auth", () => ({
   getCurrentUser: vi.fn(),
   isSuperAdmin: vi.fn((user: UserWithRole) => user.isSuperAdmin === true),
   hasCapability: vi.fn((user: UserWithRole, capability: string) => user.isSuperAdmin === true || user.role?.[capability as keyof NonNullable<UserWithRole["role"]>] === true),
}));
vi.mock("@/app/actions", () => ({ logoutAction: vi.fn() }));

function collectRoutes(dir: string, base = ""): string[] {
   const routes: string[] = [];
   for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) routes.push(...collectRoutes(path.join(dir, entry.name), `${base}/${entry.name}`));
      else if (entry.name === "page.tsx") routes.push(base || "/");
   }
   return routes;
}
const ROUTES = collectRoutes(path.resolve(import.meta.dirname, "../app")).map((route) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+").replace(/\(([^)]+)\)\/?/g, "")}$`));
const routeExists = (href: string) => ROUTES.some((pattern) => pattern.test(href.split("?")[0]));

const persona = (caps: Record<string, boolean> = {}, options: { top?: boolean; superAdmin?: boolean } = {}) => ({
   id: 7, fullName: "Example", isSuperAdmin: options.superAdmin ?? false,
   role: { ...caps, name: "Employee", isTopOfHierarchy: options.top ?? false }, adminRole: Object.keys(caps).length ? caps : null,
}) as unknown as UserWithRole;

async function nav(user: UserWithRole) {
   vi.mocked(getCurrentUser).mockResolvedValue(user);
   const element = await Nav({ children: null }) as ReactElement<{ groups: SidebarGroup[] }>;
   const items = element.props.groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })));
   return { groups: element.props.groups, items, hrefs: new Set(items.map((item) => item.href)) };
}

const PERSONAS: Record<string, UserWithRole> = {
   employee: persona(),
   teamLead: persona({ canViewResources: true, canCreateRequest: true, canViewPerformanceDetail: true }),
   developmentManager: persona({ canViewProjects: true, canViewResources: true, canViewPerformanceDetail: true }),
   resourceManager: persona({ canViewResources: true, canViewAllResources: true, canViewBench: true, canViewForecast: true, canViewAllRequests: true, canManageRequests: true, canManageSkills: true, canViewProjects: true, canAssignResources: true, canEditAssignment: true }),
   performanceManager: persona({ canViewPerformanceSummary: true, canManagePerformance: true, canManageStaffRoles: true }),
   management: persona({ canManagePerformance: true, canViewPerformanceSummary: true, canViewForecast: true, canViewCapacity: true, canViewAllLeave: true, canViewAuditLog: true }, { top: true }),
   superAdmin: persona({}, { superAdmin: true }),
};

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

describe("F4 navigation integrity", () => {
   for (const [name, user] of Object.entries(PERSONAS)) {
      it(`${name}: every link resolves to a real page, with no duplicate links or labels`, async () => {
         const { items } = await nav(user);
         const dead = items.filter((item) => !item.external && !routeExists(item.href.replace(/^\/(performance\/360|resources)\/7$/, "$&")));
         expect(dead.map((item) => item.href)).toEqual([]);
         expect(new Set(items.map((item) => item.href)).size).toBe(items.length);
         expect(new Set(items.map((item) => item.label)).size).toBe(items.length);
      });
   }

   it("groups are the coherent V1 set and never empty", async () => {
      const { groups } = await nav(PERSONAS.superAdmin);
      expect(groups.map((g) => g.label)).toEqual(["Home", "My Work", "Resources", "Administration"]);
      for (const persona of Object.values(PERSONAS)) expect((await nav(persona)).groups.every((g) => g.items.length > 0)).toBe(true);
   });

   it("employee sees personal routes only: no Resource, KPI or user administration", async () => {
      const { hrefs, items } = await nav(PERSONAS.employee);
      for (const href of ["/home", "/attention", "/resources/my-projects", "/me", "/leave"]) expect(hrefs.has(href)).toBe(true);
      expect([...hrefs].filter((href) => href.startsWith("/admin/"))).toEqual([]);
      for (const href of ["/resources", "/resources/bench", "/team/360", "/analytics", "/performance/scores"]) expect(hrefs.has(href)).toBe(false);
      expect(items.some((item) => item.group === "Administration")).toBe(false);
   });

   it("team lead retains resource allocation while hidden sections stay absent", async () => {
      const { hrefs } = await nav(PERSONAS.teamLead);
      for (const href of ["/resources", "/resources/overview", "/resources/timeline"]) expect(hrefs.has(href)).toBe(true);
      for (const href of ["/admin/users", "/admin/resource-demand", "/admin/resource-forecast", "/admin/departments", "/admin/roles", "/admin/admin-roles", "/admin/audit-log", "/admin/leave-types", "/admin/project-readiness"]) expect(hrefs.has(href)).toBe(false);
   });

   it("management retains permitted administration while insight menus stay hidden", async () => {
      const { hrefs } = await nav(PERSONAS.management);
      for (const href of ["/admin/audit-log", "/attention"]) expect(hrefs.has(href)).toBe(true);
      for (const href of ["/admin/users", "/admin/roles", "/admin/admin-roles", "/admin/leave-types", "/admin/skills", "/admin/settings", "/admin/projects"]) expect(hrefs.has(href)).toBe(false);
   });

   it("resource manager gets the resource routes (readiness is no longer in the sidebar) but not KPI administration", async () => {
      const { hrefs } = await nav(PERSONAS.resourceManager);
      for (const href of ["/resources", "/resources/bench", "/admin/projects"]) expect(hrefs.has(href)).toBe(true);
      expect(hrefs.has("/admin/project-readiness")).toBe(false);
      for (const href of ["/admin/roles", "/admin/kpis", "/admin/users", "/performance/calibration"]) expect(hrefs.has(href)).toBe(false);
   });

   it("requested hidden navigation stays absent even for Super Admin", async () => {
      const { hrefs } = await nav(PERSONAS.superAdmin);
      for (const href of ["/team", "/team/360", "/leave/team", "/analytics", "/performance/scores", "/concerns", "/comments", "/resources/requests", "/admin/resource-demand", "/admin/resource-forecast", "/resources/pmo"]) expect(hrefs.has(href)).toBe(false);
      expect(hrefs.has("/admin/hierarchy")).toBe(true);
   });
});
