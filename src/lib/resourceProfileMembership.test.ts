import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ResourcePage from "@/app/resources/[userId]/page";
import { getAuthorizedResourceContext } from "@/lib/resource/public";
import { hasCapability } from "@/lib/auth";
import { getLeadershipProjects } from "@/lib/projectMembership";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 163 })), canViewStaffLevel: vi.fn(() => false), hasCapability: vi.fn(() => false) }));
vi.mock("@/lib/resource/public", () => ({ getAuthorizedResourceContext: vi.fn(), getAuthorizedResourceHistory: vi.fn(async () => []) }));
vi.mock("@/lib/performance/public", () => ({ getAuthorizedPerformanceSummary: vi.fn(async () => null) }));
vi.mock("@/lib/skill/public", () => ({ getAuthorizedUserSkills: vi.fn(async () => []) }));
vi.mock("@/lib/projectMembership", () => ({ getLeadershipProjects: vi.fn() }));
vi.mock("@/components/ResourceActions", () => ({ default: () => null }));

const context = { userId: 163, fullName: "Rizwan Karim", jobTitle: "Tech Lead", departmentName: "Project Delivery", requiresProject: true, allocationStatus: "BENCH", totalAllocation: 0, availableCapacity: 100, isShared: false, currentAssignments: [], futureAssignments: [], upcomingReleases: [] };
const project = { id: 24, name: "Wifak", status: "ACTIVE", relations: ["TEAM_LEAD"] };
const render = async () => renderToStaticMarkup(await ResourcePage({ params: Promise.resolve({ userId: "163" }), searchParams: Promise.resolve({}) }));
beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(hasCapability).mockImplementation(() => false);
   vi.mocked(getAuthorizedResourceContext).mockResolvedValue(context as never);
   vi.mocked(getLeadershipProjects).mockResolvedValue([]);
});
describe("My Allocation project membership", () => {
   it("shows the existing Team Lead project without bench or no-project messages", async () => {
      vi.mocked(getLeadershipProjects).mockResolvedValue([project] as never);
      const html = await render();
      expect(html).toContain("On a project");
      expect(html).toContain("Wifak");
      expect(html).toContain("Team Lead");
      expect(html).toContain("current-leadership-project");
      expect(html).toContain("/resources/my-projects/24");
      expect(html).not.toMatch(/On bench|on the bench|Not on any project|100.*free/);
      expect(html).toContain("Allocation not recorded");
   });
   it("retains bench status when there is no current project membership", async () => {
      const html = await render();
      expect(html).toContain("On bench");
      expect(html).toContain("This person is on the bench.");
   });
   it("does not count a completed leadership project as a current assignment", async () => {
      vi.mocked(getLeadershipProjects).mockResolvedValue([{ ...project, status: "COMPLETED" }] as never);
      expect(await render()).not.toContain("current-leadership-project");
   });
   it("does not read leadership projects when the authorized resource is inaccessible", async () => {
      vi.mocked(getAuthorizedResourceContext).mockResolvedValue(null);
      expect(await render()).toContain("Employee not found");
      expect(getLeadershipProjects).not.toHaveBeenCalled();
   });
});

it("offers employee profile details only to a privileged resource viewer", async () => {
   expect(await render()).not.toContain("view-employee-profile");
   vi.mocked(hasCapability).mockImplementation((_actor, capability) => capability === "canViewEmployeeProfiles");
   const html=await render();
   expect(html).toContain("view-employee-profile");expect(html).toContain('/admin/users/163');
});
