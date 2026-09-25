import { describe, expect, it } from "vitest";
import { assessIntervalCapacity, type EffectiveAssignment } from "@/lib/resourceAllocationMath";
import { scorePeriodLabel, weeksOverlappingMonth } from "@/lib/reviewPeriodDisplay";
import { toCSV } from "@/lib/resourceExport";
import { assertDisposableDatabaseUrl, assertResourceSeedPrerequisites } from "../../prisma/verificationDatabase";
import { canViewRequestDetail } from "@/lib/requestVisibility";
import type { UserWithRole } from "@/lib/auth";
import { spawnSync } from "node:child_process";

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
function assignment(id: number, allocationPercentage: number, start: string, end: string | null): EffectiveAssignment & { id: number } {
   return { id, allocationPercentage, startDate: date(start), plannedReleaseDate: end ? date(end) : null, actualReleaseDate: null, status: "PLANNED" };
}

describe("interval-wide capacity", () => {
   it("catches an overload beginning after proposed start and ending before proposed release", () => {
      const result = assessIntervalCapacity([assignment(7, 100, "2026-02-01", "2026-03-01")], {
         allocationPercentage: 50, startDate: date("2026-01-01"), plannedReleaseDate: date("2026-04-01"),
      });
      expect(result.maximumResultingAllocation).toBe(150);
      expect(result.conflictBoundaries.map((boundary) => boundary.toISOString().slice(0, 10))).toEqual(["2026-02-01"]);
      expect(result.conflictingAssignmentIds).toEqual([7]);
   });

   it("sums multiple overlaps and treats a same-time release/start as exclusive", () => {
      const result = assessIntervalCapacity([
         assignment(1, 60, "2026-01-01", "2026-03-01"),
         assignment(2, 50, "2026-02-01", "2026-04-01"),
      ], { allocationPercentage: 30, startDate: date("2026-02-15"), plannedReleaseDate: date("2026-05-01") });
      expect(result.maximumResultingAllocation).toBe(140);
      expect(result.conflictingAssignmentIds).toEqual([1, 2]);
      const boundary = assessIntervalCapacity([assignment(3, 100, "2026-01-01", "2026-03-01")], {
         allocationPercentage: 100, startDate: date("2026-03-01"), plannedReleaseDate: date("2026-04-01"),
      });
      expect(boundary.isOverallocated).toBe(false);
      expect(boundary.maximumResultingAllocation).toBe(100);
      const afterProposedEnd = assessIntervalCapacity([assignment(4, 100, "2026-04-01", null)], {
         allocationPercentage: 50, startDate: date("2026-01-01"), plannedReleaseDate: date("2026-04-01"),
      });
      expect(afterProposedEnd.isOverallocated).toBe(false);
   });
});

describe("period display and identity inputs", () => {
   it.each([
      ["WEEKLY", "2026-W38"],
      ["MONTHLY", "September 2026"],
      ["QUARTERLY", "Q3 2026"],
      ["ANNUAL", "2026 annual"],
   ])("renders %s without parsing its free-form label", (_frequency, label) => {
      expect(scorePeriodLabel({ reviewPeriod: { label }, isoWeek: "2026-W38" })).toBe(label);
   });
   it("only formats a legacy ISO week as an ISO week", () => {
      expect(scorePeriodLabel({ isoWeek: "Monthly review" })).toBe("Monthly review");
      expect(weeksOverlappingMonth(date("2026-09-01"), date("2026-10-01"))).toContain("2026-W40");
   });
});

describe("safety preflights", () => {
   it("checks the actual database path, excluding hostname, username and query text", () => {
      expect(assertDisposableDatabaseUrl("mysql://user:pw@localhost:3306/xone_verify_fresh")).toBe("xone_verify_fresh");
      for (const url of [
         "mysql://user:pw@xone_verify_host/production",
         "mysql://xone_verify_user:pw@localhost/production",
         "mysql://user:pw@localhost/production?tag=xone_verify_fresh",
         "mysql://user:pw@localhost/xone_verify",
      ]) expect(() => assertDisposableDatabaseUrl(url)).toThrow();
   });
   it("rejects missing seed prerequisites before destructive work begins", () => {
      expect(() => assertResourceSeedPrerequisites(9, 10, 35)).toThrow("Not enough");
      expect(() => assertResourceSeedPrerequisites(10, 9, 35)).toThrow("source records");
      expect(() => assertResourceSeedPrerequisites(10, 10, 35)).not.toThrow();
   });
   it("the migration script refuses a marker in the hostname before invoking Prisma", () => {
      const result = spawnSync("bash", ["scripts/verify-migrations.sh"], {
         cwd: process.cwd(),
         env: {
            ...process.env,
            XONE_MIGRATION_VERIFY: "true",
            NODE_ENV: "test",
            DATABASE_URL: "mysql://user:fake@xone_verify_host/production",
         },
         encoding: "utf8",
      });
      expect(result.status).toBe(2);
      expect(result.stdout).toContain("Refusing unsafe database URL");
      expect(result.stdout).not.toContain("Fresh migration verification completed");
   });
});

describe("Resource CSV and request scope", () => {
   it("neutralizes every spreadsheet formula prefix and quotes hostile fields", () => {
      const csv = toCSV(["Name"], ["=1+1", "+CMD", "-1+2", "@SUM(A1:A2)", "a,\"b\"\r\nc"].map((Name) => ({ Name })));
      for (const prefix of ["'=1+1", "'+CMD", "'-1+2", "'@SUM(A1:A2)"]) expect(csv).toContain(prefix);
      expect(csv).toContain('"a,\"\"b\"\" c"');
   });
   it("permits the requester/current lead and scoped manager but denies unrelated leads", () => {
      const actor = (id: number, capability: "canCreateRequest" | "canManageRequests" | "canViewAllRequests"): UserWithRole =>
         ({ id, isSuperAdmin: false, adminRole: { [capability]: true } } as unknown as UserWithRole);
      const request = { requestedByUserId: 2, projectTeam: { teamLeadUserId: 3 } };
      expect(canViewRequestDetail(actor(2, "canCreateRequest"), request)).toBe(true);
      expect(canViewRequestDetail(actor(3, "canCreateRequest"), request)).toBe(true);
      expect(canViewRequestDetail(actor(4, "canCreateRequest"), request)).toBe(false);
      expect(canViewRequestDetail(actor(4, "canManageRequests"), request)).toBe(true);
   });
});
