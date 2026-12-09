import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { savePmoMilestone, savePmoRisk } from "@/lib/project/pmoTracking";

vi.mock("@/lib/auditLog", async (original) => { const actual = await original<typeof import("@/lib/auditLog")>(); return { ...actual, writeOperationalAudit: vi.fn(actual.writeOperationalAudit) }; });
let actor: UserWithRole, projectId: number;
beforeEach(async () => {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
   actor = await prisma.user.create({ data: { username: "root", fullName: "Root", passwordHash: "x", isSuperAdmin: true }, include: { role: true, adminRole: true } });
   projectId = (await prisma.project.create({ data: { name: "Project", projectCode: "P1", status: "PLANNED" } })).id;
});

describe("PMO tracking persistence", () => {
   it("creates and updates milestones with durable audit events", async () => {
      const created = await savePmoMilestone(actor, { projectId, title: "Release", dueDate: "2026-12-15", status: "PLANNED" });
      await savePmoMilestone(actor, { id: created.id, projectId, title: "Release", dueDate: "2026-12-16", status: "COMPLETED" });
      expect((await prisma.projectMilestone.findUniqueOrThrow({ where: { id: created.id } })).status).toBe("COMPLETED");
      expect(await prisma.auditLog.count({ where: { action: { startsWith: "PROJECT_MILESTONE_" } } })).toBe(2);
   });
   it("rolls back a risk mutation when its audit cannot be committed", async () => {
      vi.mocked(writeOperationalAudit).mockRejectedValueOnce(new Error("Audit failed"));
      await expect(savePmoRisk(actor, { projectId, title: "Dependency", severity: "HIGH", status: "OPEN", mitigation: "Check vendor" })).rejects.toThrow("Audit failed");
      expect(await prisma.projectRisk.count()).toBe(0);
   });
   it("rejects cross-project item updates and preserves the original record", async () => {
      const original = await savePmoRisk(actor, { projectId, title: "Original", severity: "LOW", status: "OPEN", mitigation: "" });
      const other = await prisma.project.create({ data: { name: "Other", projectCode: "P2" } });
      await expect(savePmoRisk(actor, { id: original.id, projectId: other.id, title: "Changed", severity: "HIGH", status: "CLOSED", mitigation: "" })).rejects.toThrow();
      expect((await prisma.projectRisk.findUniqueOrThrow({ where: { id: original.id } })).title).toBe("Original");
   });
});
