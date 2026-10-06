import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "@/lib/prisma";
import { requireCapability, requireUser } from "@/lib/auth";
import { hasActiveDirectReports } from "@/lib/hierarchy";
import { deactivateUserAction, reactivateUserAction, suspendUserAction, unsuspendUserAction } from "@/app/admin/users/actions";
import TeamLeadRequestDetailPage from "@/app/resources/requests/[requestId]/page";
import MyRequestsPage from "@/app/resources/requests/page";
import { createResourceRequestAction } from "@/app/resources/requests/actions";

vi.mock("@/lib/auth", () => ({
   requireCapability: vi.fn(),
   requireUser: vi.fn(),
   isSuperAdmin: vi.fn((user: { isSuperAdmin?: boolean }) => user.isSuperAdmin === true),
   hasCapability: vi.fn((user: { isSuperAdmin?: boolean; adminRole?: Record<string, boolean> }, key: string) =>
      user.isSuperAdmin === true || user.adminRole?.[key] === true),
}));
vi.mock("@/components/screen/ResourceWorkspace", () => ({ default: () => null }));
vi.mock("@/lib/hierarchy", () => ({ hasActiveDirectReports: vi.fn(async () => false), isSelfOrDescendant: vi.fn(async () => false) }));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({
   redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }),
   notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const limited = { id: 9, fullName: "Operator", isSuperAdmin: false, adminRole: { canManageUsers: true, canSuspendUsers: true } };
const root = { id: 10, fullName: "Root", isSuperAdmin: true, isAdmin: true, roleId: null, email: null, username: "root" };
const form = () => { const value = new FormData(); value.set("userId", "10"); return value; };

describe("root account lifecycle", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(requireCapability).mockResolvedValue(limited as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue(root as never);
      vi.mocked(hasActiveDirectReports).mockResolvedValue(false);
   });
   it.each([
      ["deactivate", deactivateUserAction],
      ["reactivate", reactivateUserAction],
      ["suspend", suspendUserAction],
      ["unsuspend", unsuspendUserAction],
   ])("denies delegated %s of a root target before mutation", async (_name, action) => {
      await expect(action(form())).rejects.toThrow("Only%20a%20Super%20Admin");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });
   it.each([
      ["deactivate", deactivateUserAction],
      ["reactivate", reactivateUserAction],
      ["suspend", suspendUserAction],
      ["unsuspend", unsuspendUserAction],
   ])("allows an explicit root to %s another root", async (_name, action) => {
      vi.mocked(requireCapability).mockResolvedValue({ ...root, id: 11 } as never);
      const tx = { user: { update: vi.fn(async () => root) }, auditLog: { create: vi.fn(async () => ({ id: 1 })) } };
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      await expect(action(form())).rejects.toThrow("REDIRECT:");
      expect(tx.user.update).toHaveBeenCalledOnce();
   });
});

describe("Team Lead request detail journey", () => {
   const request = {
      id: 7, requestedByUserId: 2, projectId: 4, project: { name: "Apollo" },
      projectTeam: { name: "Platform", teamLeadUserId: 3 },
      requiredStaffRole: { name: "Engineer" }, requestedProjectRole: null,
      _count: { assignments: 0 }, status: "REQUESTED", priority: "HIGH",
      numberOfResources: 2, allocationPercentage: 50,
      requiredFromDate: new Date("2026-10-01"), requiredUntilDate: new Date("2026-12-01"),
      reason: null, comments: null, rejectionReason: null,
   };
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.resourceRequest.findUnique).mockResolvedValue(request as never);
      vi.mocked(prisma.resourceRequestCandidate.findMany).mockResolvedValue([] as never);
   });
   it("renders the created request for its lead through the live detail URL", async () => {
      vi.mocked(requireUser).mockResolvedValue({ id: 2, isSuperAdmin: false, adminRole: { canCreateRequest: true } } as never);
      const html = renderToStaticMarkup(await TeamLeadRequestDetailPage({
         params: Promise.resolve({ requestId: "7" }), searchParams: Promise.resolve({ created: "1" }),
      }));
      expect(html).toContain("Resource Request #7");
      expect(html).toContain("Request submitted.");
      expect(html).toContain("Apollo");
      vi.mocked(prisma.resourceRequest.findMany).mockResolvedValue([request] as never);
      const listHtml = renderToStaticMarkup(await MyRequestsPage({ searchParams: Promise.resolve({}) }));
      expect(listHtml).toContain('href="/resources/requests/7"');
   });
   it("redirects a newly created Team Lead request to its authorized detail page", async () => {
      vi.mocked(requireUser).mockResolvedValue({ id: 2, isSuperAdmin: false, adminRole: { canCreateRequest: true } } as never);
      vi.mocked(prisma.projectTeam.findUnique).mockResolvedValue({ id: 5, projectId: 4, teamLeadUserId: 2, active: true } as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 2, isActive: true, isSuspended: false } as never);
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ id: 4, status: "ACTIVE" } as never);
      vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
      const tx = {
         resourceRequest: { create: vi.fn(async () => ({ id: 7, project: { name: "Apollo" }, requestedBy: { fullName: "Lead" } })) },
         auditLog: { create: vi.fn(async () => ({ id: 1 })) },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
      const form = new FormData();
      for (const [key, value] of Object.entries({
         projectId: "4", projectTeamId: "5", requiredStaffRoleId: "6",
         numberOfResources: "2", allocationPercentage: "50",
         requiredFromDate: "2026-10-01", requiredUntilDate: "2026-12-01", priority: "HIGH",
      })) form.set(key, value);
      await expect(createResourceRequestAction(form)).rejects.toThrow("REDIRECT:/resources/requests/7?created=1");
      expect(tx.resourceRequest.create).toHaveBeenCalledOnce();
   });
   it("denies an unrelated lead by direct URL but permits the current team lead and manager", async () => {
      const page = () => TeamLeadRequestDetailPage({
         params: Promise.resolve({ requestId: "7" }), searchParams: Promise.resolve({}),
      });
      vi.mocked(requireUser).mockResolvedValue({ id: 5, isSuperAdmin: false, adminRole: { canCreateRequest: true } } as never);
      await expect(page()).rejects.toThrow("NOT_FOUND");
      vi.mocked(requireUser).mockResolvedValue({ id: 3, isSuperAdmin: false, adminRole: { canCreateRequest: true } } as never);
      expect(renderToStaticMarkup(await page())).toContain("Resource Request #7");
      vi.mocked(requireUser).mockResolvedValue({ id: 6, isSuperAdmin: false, adminRole: { canManageRequests: true } } as never);
      expect(renderToStaticMarkup(await page())).toContain("Resource Request #7");
   });
});
