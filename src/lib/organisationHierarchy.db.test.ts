import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import type { UserWithRole } from "@/lib/auth";
import { saveOrganisationReporting } from "@/lib/organisationHierarchy";

let actor: UserWithRole, departmentId: number, roleId: number, leaderId: number, employeeId: number, childId: number;
beforeEach(async () => {
   // dbTestSetup refuses the application database; only disposable databases are truncated.
   await prisma.$transaction(async (tx) => {
      const tables = await tx.$queryRaw<{ TABLE_NAME: string }[]>`SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE'`;
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
      for (const { TABLE_NAME } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${TABLE_NAME}\``);
      await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");
   }, { timeout: 60_000 });
   actor = await prisma.user.create({ data: { username: "root", fullName: "Root", passwordHash: "x", isSuperAdmin: true }, include: { role: true, adminRole: true } });
   departmentId = (await prisma.department.create({ data: { name: "Delivery" } })).id;
   roleId = (await prisma.role.create({ data: { name: "Engineer", departmentId } })).id;
   leaderId = (await prisma.user.create({ data: { username: "leader", fullName: "Leader", passwordHash: "x", departmentId, roleId } })).id;
   employeeId = (await prisma.user.create({ data: { username: "employee", fullName: "Employee", passwordHash: "x", departmentId, roleId, reportsToId: leaderId } })).id;
   childId = (await prisma.user.create({ data: { username: "child", fullName: "Child", passwordHash: "x", departmentId, roleId, reportsToId: employeeId } })).id;
});
const input = () => ({ employeeId, roleId, departmentId, reportsToId: leaderId, jobTitle: "Senior Engineer" });
describe("organisation hierarchy in MySQL", () => {
   it("saves a reporting change with durable audit and preserves the person's reporting team", async () => {
      await saveOrganisationReporting(actor, input());
      expect(await prisma.user.findUniqueOrThrow({ where: { id: employeeId } })).toMatchObject({ jobTitle: "Senior Engineer", reportsToId: leaderId });
      expect(await prisma.user.findUniqueOrThrow({ where: { id: childId } })).toMatchObject({ reportsToId: employeeId });
      expect(await prisma.auditLog.count({ where: { action: "ORGANISATION_REPORTING_UPDATED", actorId: actor.id, targetUserId: employeeId } })).toBe(1);
   });
   it("blocks circular reporting through inactive employees without changing records", async () => {
      await prisma.user.update({ where: { id: employeeId }, data: { isActive: false } });
      await expect(saveOrganisationReporting(actor, { ...input(), employeeId: leaderId, reportsToId: childId })).rejects.toThrow("circular");
      expect((await prisma.user.findUniqueOrThrow({ where: { id: leaderId } })).reportsToId).toBeNull();
      expect(await prisma.auditLog.count()).toBe(0);
   });
   it("rolls back reporting changes if the audit actor is invalid", async () => {
      await expect(saveOrganisationReporting({ ...actor, id: 999999 }, input())).rejects.toThrow();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: employeeId } })).jobTitle).toBeNull();
   });
   it("cannot commit concurrent reporting changes that would form a cycle", async () => {
      const peer = await prisma.user.create({ data: { username: "peer", fullName: "Peer", passwordHash: "x", departmentId, roleId } });
      const results = await Promise.allSettled([
         saveOrganisationReporting(actor, { ...input(), employeeId: leaderId, reportsToId: peer.id }),
         saveOrganisationReporting(actor, { ...input(), employeeId: peer.id, reportsToId: leaderId }),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const [leader, other] = await Promise.all([
         prisma.user.findUniqueOrThrow({ where: { id: leaderId } }),
         prisma.user.findUniqueOrThrow({ where: { id: peer.id } }),
      ]);
      expect(leader.reportsToId === peer.id && other.reportsToId === leaderId).toBe(false);
   });
});
