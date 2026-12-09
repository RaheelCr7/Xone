import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getResourceScope } from "@/lib/authorization";
import type { UserWithRole } from "@/lib/auth";
const actor = { id: 159, isSuperAdmin: false, role: { canViewResources: true } } as UserWithRole;
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.project.findMany).mockResolvedValue([]);
  vi.mocked(prisma.user.findMany).mockResolvedValue([]);
});
it("includes unassigned employees only from active departments headed by the actor", async () => {
  vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 64 }, { id: 68 }] as never);
  expect(await getResourceScope(actor)).toEqual([159, 64, 68]);
  expect(prisma.user.findMany).toHaveBeenCalledWith({
    where: { isActive: true, department: { active: true, hodId: 159 } }, select: { id: true },
  });
});
it("does not grant department access just from a title or department membership", async () => {
  expect(await getResourceScope(actor)).toEqual([159]);
});
it("still requires resource visibility permission", async () => {
  expect(await getResourceScope({ ...actor, role: null })).toEqual([159]);
  expect(prisma.user.findMany).not.toHaveBeenCalled();
});
