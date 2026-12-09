import { beforeEach, describe, expect, it, vi } from "vitest";
// Leadership capacity is integration-tested separately; these unit harnesses isolate their original command rules.
vi.mock("@/lib/project/leadershipAllocations", () => ({ syncLeadershipAllocations: vi.fn(async () => undefined) }));
import { prisma } from "@/lib/prisma";
import { createProject, updateProject } from "@/lib/resourceProjects";
import { listProjectManagers } from "@/lib/project/projectManagers";

beforeEach(() => {
   vi.clearAllMocks();
   vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
});

describe("Project Manager department eligibility", () => {
   it("lists only active, non-suspended resources in the active Project Management department", async () => {
      vi.mocked(prisma.user.findMany).mockResolvedValue([]);
      await listProjectManagers();
      expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
         isActive: true, isSuspended: false, isSuperAdmin: false,
         department: { name: "Project Management", active: true },
      } }));
   });

   it("rejects an ineligible manager before creating a project", async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
      await expect(createProject({ name: "New project", projectCode: "NEW", projectManagerUserId: 7 })).rejects.toThrow("Project Management department");
      expect(prisma.project.create).not.toHaveBeenCalled();
   });

   it("also rejects an ineligible manager when updating project leadership", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue({ projectManagerUserId: null, hopUserId: null } as never);
      vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
      await expect(updateProject(1, { projectManagerUserId: 7 }, 1)).rejects.toThrow("Project Management department");
      expect(prisma.project.update).not.toHaveBeenCalled();
   });

   it("accepts an eligible manager and checks department membership inside the creation transaction", async () => {
      vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: 7 } as never);
      vi.mocked(prisma.project.create).mockResolvedValue({ id: 1 } as never);
      await createProject({ name: "New project", projectCode: "NEW", projectManagerUserId: 7 });
      expect(prisma.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 7, department: { name: "Project Management", active: true } }) }));
      expect(prisma.project.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ projectManagerUserId: 7 }) }));
   });

   it("still allows creating a project without assigning a Project Manager", async () => {
      vi.mocked(prisma.project.create).mockResolvedValue({ id: 1 } as never);
      await createProject({ name: "New project", projectCode: "NEW" });
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
   });
});
