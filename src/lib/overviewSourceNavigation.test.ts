import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import OverviewPage from "@/app/resources/overview/page";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(), hasCapability: (actor: { root?: boolean; caps: string[] }, capability: string) => actor.root || actor.caps.includes(capability) }));
vi.mock("@/lib/resourceBoard", () => ({ getAllocationBoard: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/lib/resourceBench", () => ({ getBenchUsers: vi.fn(async () => []) }));
vi.mock("@/lib/units", () => ({ getDepartmentOptions: vi.fn(async () => [{ id: 1, name: "Delivery", tone: "indigo" }]) }));
vi.mock("@/lib/resource/resourceTimeOff", () => ({ getResourceTimeOff: vi.fn(async () => []) }));

function collect(node: ReactNode, hrefs: string[] = []): string[] {
   if (Array.isArray(node)) { for (const child of node) collect(child, hrefs); }
   else if (node && typeof node === "object" && "props" in node) {
      const props = node.props as { href?: string; children?: ReactNode };
      if (props.href) hrefs.push(props.href);
      collect(props.children, hrefs);
   }
   return hrefs;
}
async function links(caps: string[], root = false) {
   vi.mocked(requireUser).mockResolvedValue({ id: 1, caps, root } as never);
   return collect(await OverviewPage({ searchParams: Promise.resolve({}) }));
}
beforeEach(() => { vi.mocked(prisma.projectResourceAssignment.findMany).mockResolvedValue([]); });

describe("overview navigation to chart source records", () => {
   it("gives Super Admin navigation to all source editors", async () => {
      expect(await links([], true)).toEqual(expect.arrayContaining(["/admin/users", "/admin/departments", "/admin/departments/1", "/admin/projects", "/resources?view=list", "/leave/team", "/leave/approvals", "/admin/holidays"]));
   });
   it("keeps editor navigation hidden from resource viewers", async () => {
      const hrefs = await links(["canViewResources"]);
      expect(hrefs.some((href) => href.startsWith("/admin/"))).toBe(false);
      expect(hrefs).not.toContain("/leave/approvals");
      expect(hrefs).not.toContain("/resources?view=list");
   });
   it("shows only the source editors the actor may manage", async () => {
      const hrefs = await links(["canViewResources", "canManageDepartments"]);
      expect(hrefs).toContain("/admin/departments/1");
      expect(hrefs).not.toContain("/admin/users");
      expect(hrefs).not.toContain("/admin/projects");
      expect(hrefs).not.toContain("/leave/approvals");
   });
});
