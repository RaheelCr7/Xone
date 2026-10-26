import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

type Actor = { id: number; caps: string[] };
let current: Actor = { id: 1, caps: [] };

vi.mock("@/lib/auth", () => ({
   requireUser: vi.fn(async () => ({ id: current.id })),
   requireCapability: vi.fn(async (capability: string) => {
      if (!current.caps.includes(capability)) throw new Error("REDIRECT:/");
      return { id: current.id };
   }),
   hasCapability: vi.fn((_user: unknown, capability: string) => current.caps.includes(capability)),
   isSuperAdmin: vi.fn(() => false),
}));
vi.mock("@/lib/resourceTransfers", () => ({
   moveResource: vi.fn(async () => ({ requiresConfirmation: false, assignment: { projectId: 9 } })),
   changeAssignmentTeamLead: vi.fn(async () => ({ requiresConfirmation: false, assignment: { projectId: 4 } })),
}));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { changeTeamLeadAction, moveResourceAction } from "@/app/admin/projects/[projectId]/actions";
import { removeTeamLeadAction, setDevelopmentManagerAction } from "@/app/admin/projects/actions";
import { changeAssignmentTeamLead, moveResource } from "@/lib/resourceTransfers";

const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const moveForm = form({ projectId: "4", assignmentId: "5", target: "9:8", effectiveDate: "2030-11-01" });
const tlForm = form({ projectId: "4", assignmentId: "5", targetTeamLeadUserId: "8", effectiveDate: "2030-11-01" });

describe("F1 Resource administration stays capability-gated (visibility != mutation authority)", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ projectId: 4 } as never);
   });

   const denied = async (fn: () => Promise<unknown>) => { await expect(fn()).rejects.toThrow(/REDIRECT:/); };

   it("an ordinary Employee cannot move a resource or change a Team Lead", async () => {
      current = { id: 1, caps: [] };
      await denied(() => moveResourceAction(moveForm));
      await denied(() => changeTeamLeadAction(tlForm));
      expect(moveResource).not.toHaveBeenCalled();
      expect(changeAssignmentTeamLead).not.toHaveBeenCalled();
   });

   it("Management with organization-wide READ capabilities has no mutation authority", async () => {
      current = { id: 2, caps: ["canViewAllResources", "canViewProjects", "canViewResources", "canViewBench", "canViewForecast"] };
      await denied(() => moveResourceAction(moveForm));
      await denied(() => changeTeamLeadAction(tlForm));
      await denied(() => setDevelopmentManagerAction(form({ projectId: "4", developmentManagerUserId: "3" })));
      await denied(() => removeTeamLeadAction(form({ projectId: "4", teamId: "5" })));
      expect(moveResource).not.toHaveBeenCalled();
   });

   it("a move needs BOTH assign and release authority", async () => {
      current = { id: 3, caps: ["canAssignResources"] };
      await expect(moveResourceAction(moveForm)).rejects.toThrow(/error=/);
      current = { id: 3, caps: ["canScheduleRelease"] };
      await expect(moveResourceAction(moveForm)).rejects.toThrow(/error=/);
      expect(moveResource).not.toHaveBeenCalled();
   });

   it("a Resource administrator can move and change Team Leads", async () => {
      current = { id: 4, caps: ["canAssignResources", "canScheduleRelease", "canEditAssignment", "canEditProjects", "canManageProjectTeams"] };
      await expect(moveResourceAction(moveForm)).rejects.toThrow("REDIRECT:/admin/projects/4?moved=1");
      await expect(changeTeamLeadAction(tlForm)).rejects.toThrow("REDIRECT:/admin/projects/4?tlChanged=1");
      expect(moveResource).toHaveBeenCalledWith(expect.objectContaining({ assignmentId: 5, targetProjectId: 9, targetTeamLeadUserId: 8, actorId: 4 }));
      expect(changeAssignmentTeamLead).toHaveBeenCalledWith(expect.objectContaining({ assignmentId: 5, targetTeamLeadUserId: 8, actorId: 4 }));
   });

   it("a move cannot be smuggled through another project's page", async () => {
      current = { id: 4, caps: ["canAssignResources", "canScheduleRelease"] };
      vi.mocked(prisma.projectResourceAssignment.findUnique).mockResolvedValue({ projectId: 77 } as never);
      await expect(moveResourceAction(moveForm)).rejects.toThrow(/error=Assignment%20not%20found/);
      expect(moveResource).not.toHaveBeenCalled();
   });
});
