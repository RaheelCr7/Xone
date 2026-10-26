import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";

vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
   hasCapability: vi.fn((user: { caps?: string[]; superAdmin?: boolean }, capability: string) => user.superAdmin === true || user.caps?.includes(capability) === true),
   isSuperAdmin: vi.fn((user: { superAdmin?: boolean }) => user.superAdmin === true),
}));

import { createProject } from "@/lib/resourceProjects";
import { createAssignment } from "@/lib/resourceAssignments";
import { canViewPerformanceUser, getPerformanceScope, getResourceScope } from "@/lib/authorization";
import { getLeaveScope } from "@/lib/leave/visibility";
import { getLeaveRequestForViewer, getLeaveCalendar } from "@/lib/leave/leaveQueries";
import { executeAITool } from "@/lib/ai/toolRegistry";
import { hasCapability } from "@/lib/auth";
import { addCalendarDays, formatCalendarDay, localCalendarDay } from "@/lib/leave/leaveRules";

const day = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const as = (id: number, caps: string[] = [], extra: object = {}) => ({ id, caps, role: { isTopOfHierarchy: false }, ...extra }) as unknown as UserWithRole;

async function resetDatabase() {
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   });
}

type Cell = boolean;
interface Row { persona: string; perfScore: Cell; perfDetail: Cell; allocation: Cell; leaveDates: Cell; leaveType: Cell; leaveReason: Cell; auditDetails: Cell; aiAvailability: Cell }

describe("F4 cross-module privacy matrix (target: Emma, a Developer on Artea)", () => {
   it("matches the documented access for every persona", async () => {
      await resetDatabase();
      const role = async (name: string, top = false) => (await prisma.role.create({ data: { name, isTopOfHierarchy: top } })).id;
      const [rHod, rDev] = await Promise.all([role("HOD", true), role("Dev")]);
      const user = async (username: string, roleId: number | null, reportsToId: number | null = null) => (await prisma.user.create({ data: { username, fullName: username, email: `${username}@x.test`, passwordHash: "x", roleId, reportsToId } })).id;
      const hod = await user("hod", rHod), dm = await user("dm", rDev, hod), mgr = await user("mgr", rDev, hod), tl = await user("tl", rDev, dm);
      const tlOther = await user("tlother", rDev, dm), emp = await user("emp", rDev, mgr), peer = await user("peer", rDev, mgr), rm = await user("rm", rDev, hod), perf = await user("perf", rDev, hod), mgmt = await user("mgmt", rDev, hod), admin = await user("admin", null);
      const project = (await createProject({ projectCode: "A", name: "Artea", developmentManagerUserId: dm, initialTeamLeadUserIds: [tl, tlOther], createdBy: hod })).id;
      await createAssignment({ projectId: project, userId: emp, teamLeadUserId: tl, requireTeamLead: true, allocationPercentage: 100, startDate: day(-30), plannedReleaseDate: null, assignedByUserId: hod });
      const type = await prisma.leaveType.create({ data: { code: "ANNUAL", name: "Annual" } });
      const leave = await prisma.leaveRequest.create({ data: { userId: emp, leaveTypeId: type.id, startDate: localCalendarDay(), endDate: addCalendarDays(localCalendarDay(), 1), status: "APPROVED", reason: "PRIVATE-REASON", approverId: mgr, approverSource: "DIRECT_MANAGER" } });
      void formatCalendarDay;

      const personas: { name: string; user: UserWithRole }[] = [
         { name: "Employee (self)", user: as(emp, ["canUseAI"]) },
         { name: "Peer employee", user: as(peer, ["canUseAI"]) },
         { name: "Team Lead (owner)", user: as(tl, ["canUseAI", "canViewResources", "canViewPerformanceDetail"]) },
         { name: "Team Lead (other team)", user: as(tlOther, ["canUseAI", "canViewResources", "canViewPerformanceDetail"]) },
         { name: "Development Manager", user: as(dm, ["canUseAI", "canViewResources", "canViewPerformanceDetail", "canViewProjects"]) },
         { name: "Direct manager / approver", user: as(mgr, ["canUseAI", "canViewPerformanceDetail"]) },
         { name: "Resource Manager", user: as(rm, ["canUseAI", "canViewAllResources", "canViewResources", "canViewForecast"]) },
         { name: "Performance Manager", user: as(perf, ["canUseAI", "canManagePerformance", "canViewPerformanceSummary", "canViewPerformanceDetail"]) },
         { name: "Management", user: as(mgmt, ["canUseAI", "canManagePerformance", "canViewPerformanceSummary", "canViewPerformanceDetail", "canViewAllLeave", "canViewAllResources", "canViewAuditLog"]) },
         { name: "Super Admin", user: as(admin, [], { superAdmin: true }) },
      ];

      const rows: Row[] = [];
      for (const { name, user: actor } of personas) {
         const scope = await getLeaveScope(actor);
         const leaveRow = await getLeaveRequestForViewer(actor, leave.id);
         const calendar = await getLeaveCalendar(actor, { to: formatCalendarDay(addCalendarDays(localCalendarDay(), 5)) });
         const seenInCalendar = calendar.rows.some((row) => row.id === leave.id);
         const availability = (await executeAITool("getPersonAvailability", { userId: emp }, { user: actor })).result as { status?: string } | null;
         rows.push({
            persona: name,
            perfScore: await canViewPerformanceUser(actor, emp),
            perfDetail: hasCapability(actor, "canViewPerformanceDetail") && (await getPerformanceScope(actor)).includes(emp),
            allocation: (await getResourceScope(actor)).includes(emp),
            leaveDates: scope.orgWide || scope.relations.has(emp) || leaveRow !== null,
            leaveType: seenInCalendar,
            leaveReason: leaveRow?.reason === "PRIVATE-REASON",
            auditDetails: hasCapability(actor, "canViewAuditLog"),
            aiAvailability: availability?.status !== undefined,
         });
      }
      console.table(rows);

      const expected: Record<string, Partial<Row>> = {
         "Employee (self)": { perfScore: true, perfDetail: false, allocation: true, leaveDates: true, leaveType: true, leaveReason: true, auditDetails: false, aiAvailability: true },
         "Peer employee": { perfScore: false, perfDetail: false, allocation: false, leaveDates: false, leaveType: false, leaveReason: false, auditDetails: false, aiAvailability: false },
         "Team Lead (owner)": { allocation: true, leaveDates: true, leaveType: true, leaveReason: false, auditDetails: false, aiAvailability: true },
         "Team Lead (other team)": { allocation: false, leaveDates: false, leaveType: false, leaveReason: false, aiAvailability: false },
         "Development Manager": { allocation: true, leaveDates: true, leaveType: true, leaveReason: false, aiAvailability: true },
         "Direct manager / approver": { perfDetail: true, allocation: false, leaveDates: true, leaveType: true, leaveReason: true },
         "Resource Manager": { allocation: true, leaveDates: true, leaveType: true, leaveReason: false, perfScore: false, perfDetail: false, auditDetails: false },
         "Performance Manager": { perfScore: true, perfDetail: true, allocation: false, leaveDates: false, leaveType: false, leaveReason: false },
         "Management": { perfScore: true, perfDetail: true, allocation: true, leaveDates: true, leaveType: true, leaveReason: false, auditDetails: true, aiAvailability: true },
         "Super Admin": { perfScore: true, perfDetail: true, allocation: true, leaveDates: true, leaveType: true, leaveReason: false, auditDetails: true, aiAvailability: true },
      };
      for (const row of rows) expect({ ...row }, row.persona).toMatchObject({ persona: row.persona, ...expected[row.persona] });
      // The reason is never returned to anyone but the requester and the approver.
      expect(rows.filter((row) => row.leaveReason).map((row) => row.persona)).toEqual(["Employee (self)", "Direct manager / approver"]);
   });
});
