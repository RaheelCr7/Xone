import { describe, expect, it } from "vitest";
import { evaluateProductionLoadGuard, operatorConfirmationPhrase, type ProductionLoadFacts } from "@/lib/migration/productionLoadGuard";

const now = new Date("2026-10-01T10:00:00Z");
const good = (): ProductionLoadFacts => ({
   env: {
      XONE_PRODUCTION_DATA_LOAD: "true", XONE_EXPECTED_DB: "xone_prod", APP_TIMEZONE: "Asia/Karachi", XONE_SOURCE_SHA256: "abc",
      XONE_BACKUP_ATTESTED: "true", XONE_BACKUP_FILE: "/b.sql", XONE_BACKUP_SHA256: "def", XONE_OPERATOR_CONFIRM: operatorConfirmationPhrase("xone_prod", "2026-10-01"),
   },
   database: "xone_prod", host: "db.example", effectiveDate: "2026-10-01", sourceSha256: "abc",
   backupSha256: "def", backupModifiedAt: new Date("2026-10-01T09:00:00Z"),
   dryRun: { mode: "DRY_RUN", productionMode: true, database: "xone_prod", sourceSha256: "abc", effectiveDate: "2026-10-01", generatedAt: "2026-10-01T09:30:00Z", counts: { ASSIGNED: 70 } },
   now, activeTopOfHierarchyUsers: 1, totalUsers: 130, migrationsComplete: true,
});
const fails = (mutate: (f: ProductionLoadFacts) => void, requireDry = true) => { const f = good(); mutate(f); return evaluateProductionLoadGuard(f, { requireDryRunEvidence: requireDry }).failures.join(" | "); };

describe("production data-load guard fails closed", () => {
   it("passes only when every condition holds", () => {
      expect(evaluateProductionLoadGuard(good(), { requireDryRunEvidence: true })).toEqual({ ok: true, failures: [] });
   });
   it("each missing or wrong condition blocks on its own", () => {
      expect(fails((f) => { delete f.env.XONE_PRODUCTION_DATA_LOAD; })).toMatch(/PRODUCTION_DATA_LOAD/);
      expect(fails((f) => { delete f.env.XONE_EXPECTED_DB; })).toMatch(/XONE_EXPECTED_DB/);
      expect(fails((f) => { f.env.XONE_EXPECTED_DB = "xone_other"; })).toMatch(/does not match the connected database/);
      expect(fails((f) => { delete f.env.APP_TIMEZONE; })).toMatch(/APP_TIMEZONE/);
      expect(fails((f) => { f.env.APP_TIMEZONE = "Mars/Base"; })).toMatch(/APP_TIMEZONE/);
      expect(fails((f) => { f.sourceSha256 = "changed"; })).toMatch(/source file checksum/);
      expect(fails((f) => { f.migrationsComplete = false; })).toMatch(/migration history/);
      expect(fails((f) => { f.totalUsers = 0; })).toMatch(/no users/);
      expect(fails((f) => { f.activeTopOfHierarchyUsers = 2; })).toMatch(/Exactly one active Head of Delivery/);
      expect(fails((f) => { f.activeTopOfHierarchyUsers = 0; })).toMatch(/Exactly one active Head of Delivery/);
   });
   it("write mode needs backup attestation, checksum, freshness, operator phrase and a matching fresh dry run", () => {
      expect(fails((f) => { f.env.XONE_BACKUP_ATTESTED = "false"; })).toMatch(/BACKUP_ATTESTED/);
      expect(fails((f) => { f.backupSha256 = null; })).toMatch(/missing or empty/);
      expect(fails((f) => { f.backupSha256 = "zzz"; })).toMatch(/backup file checksum/);
      expect(fails((f) => { f.backupModifiedAt = new Date("2026-09-29T00:00:00Z"); })).toMatch(/older than 24 hours/);
      expect(fails((f) => { f.env.XONE_OPERATOR_CONFIRM = "yes"; })).toMatch(/XONE_OPERATOR_CONFIRM must be exactly/);
      expect(fails((f) => { f.dryRun = null; })).toMatch(/XONE_DRYRUN_REPORT/);
      expect(fails((f) => { f.dryRun!.database = "other"; })).toMatch(/different database/);
      expect(fails((f) => { f.dryRun!.sourceSha256 = "other"; })).toMatch(/different source/);
      expect(fails((f) => { f.dryRun!.effectiveDate = "2026-09-01"; })).toMatch(/effective date/);
      expect(fails((f) => { f.dryRun!.generatedAt = "2026-09-29T00:00:00Z"; })).toMatch(/older than 24 hours/);
      expect(fails((f) => { f.dryRun!.mode = "WRITE"; })).toMatch(/not a production-mode DRY_RUN/);
      expect(fails((f) => { f.dryRun!.counts = { FAILED: 2 }; })).toMatch(/FAILED/);
   });
   it("a dry run itself needs only the identity/config conditions, not backup or prior dry-run evidence", () => {
      const f = good();
      f.env = { XONE_PRODUCTION_DATA_LOAD: "true", XONE_EXPECTED_DB: "xone_prod", APP_TIMEZONE: "Asia/Karachi", XONE_SOURCE_SHA256: "abc" };
      f.dryRun = null;
      expect(evaluateProductionLoadGuard(f, { requireDryRunEvidence: false }).ok).toBe(true);
   });
});

import { classifySourceEmployees, summarizeClasses } from "@/lib/migration/sourceClassification";

describe("source identity classification (no fuzzy matching)", () => {
   const users = new Map([["ann", { username: "ann", isActive: true, isSuspended: false }], ["gone", { username: "gone", isActive: false, isSuspended: false }]]);
   const rows = [
      { employeeId: "A1", migrationAction: "ASSIGN" }, { employeeId: "A2", migrationAction: "EXIT_PATH" }, { employeeId: "A3", migrationAction: "ASSIGN" },
      { employeeId: "A4", migrationAction: "ASSIGN" }, { employeeId: "A5", migrationAction: "TO_BE_ALLOCATED" }, { employeeId: "A6", migrationAction: "RESIGNED_NO_ASSIGNMENT" },
      { employeeId: "A7", migrationAction: "MANUAL_SPLIT_REQUIRED" }, { employeeId: "A7", migrationAction: "MANUAL_SPLIT_REQUIRED" }, { employeeId: "A8", migrationAction: "ASSIGN" }, { employeeId: "A9", migrationAction: "ASSIGN" },
   ];
   const map = { A1: "ann", A2: "ann2", A3: "missing", A4: "gone", A5: "ann5", A6: "ann6", A7: "ann7" };
   for (const name of ["ann2", "ann5", "ann6", "ann7"]) users.set(name, { username: name, isActive: true, isSuspended: false });
   const onboarding = { A8: { username: "n8", fullName: "N", email: "n@x", staffRole: "Dev", reportsTo: "boss", department: "Eng" }, A9: { username: "n9", fullName: "N9" } };

   it("classifies every employee exactly once", () => {
      const result = classifySourceEmployees({ rows, identityMap: map, usersByUsername: users, onboarding });
      const by = Object.fromEntries(result.map((r) => [r.employeeId, r.classification]));
      expect(by).toEqual({ A1: "MATCHED", A2: "EXIT_PATH", A3: "UNRESOLVED", A4: "UNRESOLVED", A5: "TO_BE_ALLOCATED", A6: "RESIGNED", A7: "MANUAL_SPLIT_REQUIRED", A8: "NEW_USER_REQUIRED", A9: "DATA_REQUIRED" });
      expect(result.find((r) => r.employeeId === "A9")?.missingFields).toEqual(["email", "staffRole", "reportsTo", "department"]);
      expect(Object.values(summarizeClasses(result)).reduce((a, b) => a + b, 0)).toBe(9);
   });
   it("a duplicate username mapping is unresolved and nobody is invented without onboarding data", () => {
      const dup = classifySourceEmployees({ rows: [{ employeeId: "A1", migrationAction: "ASSIGN" }, { employeeId: "A2", migrationAction: "ASSIGN" }], identityMap: { A1: "ann", A2: "ann" }, usersByUsername: users });
      expect(dup.every((r) => r.classification === "UNRESOLVED")).toBe(true);
      expect(classifySourceEmployees({ rows: [{ employeeId: "Z", migrationAction: "ASSIGN" }], identityMap: {}, usersByUsername: users })[0].classification).toBe("DATA_REQUIRED");
   });
});
