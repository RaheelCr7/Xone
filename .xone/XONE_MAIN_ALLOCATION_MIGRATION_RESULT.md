# XOne Main Allocation Migration

## Overall Status

**Local dummy-data migration completed and verified on 2026-09-24.** The local `kpi_scorecard` database was reset after a private backup, migrated, seeded with 45 restored original accounts plus 87 clearly synthetic resource accounts and one demo administrator, and populated with nine project shells and 74 assignments. This is a demo allocation, not an authoritative migration of the real 87 people. Real employee identities require a verified mapping or master import before production use.

## Source Database

Local MySQL `localhost:3306/kpi_scorecard` was the reset target. Before reset it had 45 users, 10 projects, 63 assignments, and six reviews. Counts are recorded in [pre-reset-backup-manifest.json](pre-reset-backup-manifest.json). Its `resetPerformed: false` describes the instant the backup was taken, not the present database state.

## Backup Status

**PASS.** A full SQL dump and separate master-data export were saved before reset; paths, sizes and SHA-256 hashes are in [pre-reset-backup-manifest.json](pre-reset-backup-manifest.json). The SQL dump is 3,185,780 bytes; the master export is 83,546 bytes. A fresh backup was also taken immediately before the active reset. Backups and credentials are private, gitignored, and retained under `.xone/backups/`.

## Fresh Migration

**PASS.** The active local database was dropped and recreated with the guarded reset script. All 25 Prisma migrations were applied; post-reset migration status was 25/25, and Prisma validation and client generation passed.

## Master Data Restore

**PASS for the local demo.** The original 45 users and their authentication and organization master data were restored with session versions incremented, so old cookies require a fresh sign-in. The former projects, assignments and review history were not restored to the new demo database. Synthetic resource identity mapping is private in `scripts/data/main_allocation_identity_map.json`.

## Users

There are **133 users**: 45 restored original accounts, 87 active accounts named `demo_<employeeId>` with display names `Demo Resource <employeeId>`, and one `demo_admin` account. The 87 accounts are placeholders for exercising allocation UI; their names must not be interpreted as verified employee identities. The demo administrator's credential is in private `.xone/backups/demo-admin-credentials.json` and is not printed here.

## Departments

The verified active database has **8 departments**, including restored master data and demo seed data.

## Staff Roles

The verified active database has **20 staff roles**. Assignment `projectRole` preserves explicit source designations where supplied and otherwise uses the source channel. August ratings were not imported as roles or KPI scores.

## Skills

The verified active database has **35 skills** and **144 user-skill links** from restored master data.

## Projects

Exactly nine approved project shells were created: `ARTEA`, `CB_BANK`, `MAURITANIA`, `MMG`, `CFG`, `CAB`, `WIFAK`, `SUPPORT`, and `DIB`. Bench and unallocated states were not made into projects.

## Safe Assignments

**74 assignments** were created at 100% allocation effective **2026-09-24**, using the hardened `createAssignment` service. Counts by project are ARTEA 20, CB_BANK 9, MAURITANIA 9, MMG 2, CFG 16, CAB 2, WIFAK 10, SUPPORT 6, DIB 0. The service created 74 in-app notifications; SMTP delivery was disabled for the bulk demo operation. A second write run skipped all 74 existing records and left counts unchanged. See [first-write results](main-allocation-active-first-write.json), [rerun results](main-allocation-active-rerun.json), and [verification](main-allocation-active-verification.json).

## Bench

**13 known demo resources** have no active assignment: four To Be Allocated, five Exit Path, one resigned, two absent from the main allocation, and one manual split. The app's overall Bench tile shows **53** because its calculation includes every active user with 0% effective allocation: these 13 dummy resources, **39 active restored accounts** whose old assignments were not restored, and the **one unassigned demo administrator**. The other six restored accounts are inactive. Bench is derived from effective assignments; the tile does not limit itself to the 87 dummy resources or exclude administrators.

## To Be Allocated

Four source IDs remain unassigned: A1460, A1502, A1462, and A1368.

## Exit Path

Five source IDs remain unassigned: A1485, A1494, A1500, A1459, and A1369. Their account lifecycle was not changed automatically.

## Resigned

A1284 remains unassigned. The source's resigned classification did not automatically deactivate its demo account.

## Manual Split Required

A1458 appears under WIFAK and DIB with no percentages. Both rows were retained as `MANUAL_SPLIT_REQUIRED`; zero assignments were created for this account.

## New / Unresolved Resources

Eleven unique names spanning 12 project references have no verified employee IDs: Mannan, Darsha, Hassan Rizwan, Haris Baloch, Mubashira, Bilal Ansari, Mohib, Munawar Hussain, Aisha, Haroon, and Laiba. Haroon appears twice. None was matched by name or given an invented ID.

## Demand Placeholders

WIFAK `TBD 120K`, To Be Allocated `3 FE`, and Exit Path `1 BE` remain report-only placeholders; no user or assignment was created from them.

## Overallocations

**None detected.** Post-write verification reported no capacity, duplicate, or other reconciliation anomalies. A1458 was deliberately left unassigned.

## Missing Users

**Zero missing among the 87 source employee IDs in this local demo** because each has an explicit synthetic `demo_<employeeId>` account. The original 45-account master does not establish real employee-ID matches; production identity linkage remains unresolved.

## Quality Gates

After the active migration, application and test TypeScript, Prisma validation, ESLint with zero warnings, all **362 tests**, and webpack production build (**42/42 pages**) passed. Final verification found 133 users, 9 projects, 74 assignments, 13 known Bench resources, 74 notifications, 83 audits, and an empty anomalies array. The idempotent rerun skipped all 74 assignments.

## Runtime Validation

The local app was restarted on `127.0.0.1:3001`; `/login` returned HTTP 200. An authenticated demo-administrator smoke check returned HTTP 200 for `/admin/users`, `/admin/projects`, `/resources`, and `/resources/bench`; rendered Users and Resources included demo resources, and project pages included Artea. `/me` is a personal scorecard and does not list migrated resources. Previously issued sessions require sign-in again.

## Backup Location

Backup paths and hashes are in [pre-reset-backup-manifest.json](pre-reset-backup-manifest.json). The private `.xone/backups/` directory also contains the fresh pre-reset backup and demo-administrator credential. Keep these files private.

## Remaining Manual Actions

1. For real-user use, provide and verify an authoritative employee-ID-to-account mapping or import an approved 87-person master. The demo accounts are intentionally synthetic.
2. Decide A1458's WIFAK/DIB percentage split before creating either assignment.
3. Resolve the 11 unverified names and three demand placeholders through business onboarding and planning. Review Exit Path and resigned account lifecycles separately.
4. Sign in again after the reset, then view `http://localhost:3001/admin/users` for accounts or `http://localhost:3001/resources` for allocations. An account needs the relevant admin capability to open Users.

## Final Recommendation

The local dummy-data environment is ready for UI review. Do not present its synthetic resource accounts as a verified real-person migration or use this demo database as production master data. The identity, split, and onboarding decisions above remain required for that purpose.

XONE MAIN ALLOCATION MIGRATION REQUIRES CORRECTION
