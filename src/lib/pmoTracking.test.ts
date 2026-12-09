import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { pmoProjectScope } from "@/lib/resource/pmoWorkspace";
import { assertPmoProjectAccess, savePmoMilestone, savePmoRisk } from "@/lib/project/pmoTracking";

vi.mock("@/lib/auth", () => ({ hasCapability: (actor: { caps: string[] }, key: string) => actor.caps.includes(key) }));
vi.mock("@/lib/resource/pmoWorkspace", () => ({ canViewPmo: (actor: { caps: string[] }) => actor.caps.includes("canViewResources"), pmoProjectScope: vi.fn() }));
const actor = (caps = ["canViewResources", "canEditProjects"]) => ({ id: 1, caps }) as unknown as UserWithRole;

beforeEach(() => {
   vi.mocked(pmoProjectScope).mockResolvedValue([1]);
   vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)) as never);
   vi.mocked(prisma.project.findUniqueOrThrow).mockResolvedValue({ id: 1 } as never);
   vi.mocked(prisma.projectMilestone.create).mockResolvedValue({ id: 5 } as never);
   vi.mocked(prisma.projectRisk.create).mockResolvedValue({ id: 6 } as never);
   vi.mocked(prisma.auditLog.create).mockResolvedValue({ id: 1 } as never);
});

describe("PMO tracking authorization and audit", () => {
   it("rejects missing capabilities and projects outside the actor's scope", async () => {
      await expect(assertPmoProjectAccess(actor([]), 1)).rejects.toThrow("access");
      await expect(assertPmoProjectAccess(actor(["canViewResources"]), 1, true)).rejects.toThrow("access");
      await expect(assertPmoProjectAccess(actor(), 2, true)).rejects.toThrow("access");
   });
   it("validates milestone dates before writing anything", async () => {
      const create = vi.mocked(prisma.projectMilestone.create); create.mockClear();
      await expect(savePmoMilestone(actor(), { projectId: 1, title: "Release", dueDate: "2026-02-30", status: "PLANNED" })).rejects.toThrow();
      expect(create).not.toHaveBeenCalled();
   });
   it("writes milestones and their audit atomically", async () => {
      await savePmoMilestone(actor(), { projectId: 1, title: "Release", dueDate: "2026-12-15", status: "PLANNED" });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "PROJECT_MILESTONE_CREATED" }) }));
   });
   it("requires the updated item to belong to the authorized project", async () => {
      vi.mocked(prisma.projectMilestone.findFirstOrThrow).mockRejectedValueOnce(new Error("Missing"));
      const update = vi.mocked(prisma.projectMilestone.update); update.mockClear();
      await expect(savePmoMilestone(actor(), { id: 99, projectId: 1, title: "Forged", dueDate: "2026-12-15", status: "COMPLETED" })).rejects.toThrow("Missing");
      expect(prisma.projectMilestone.findFirstOrThrow).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 99, projectId: 1 } }));
      expect(update).not.toHaveBeenCalled();
   });
   it("records risk severity and fails when the operational audit fails", async () => {
      vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error("Audit unavailable"));
      await expect(savePmoRisk(actor(), { projectId: 1, title: "API dependency", severity: "HIGH", status: "OPEN", mitigation: "Confirm delivery date" })).rejects.toThrow("Audit unavailable");
   });
});
