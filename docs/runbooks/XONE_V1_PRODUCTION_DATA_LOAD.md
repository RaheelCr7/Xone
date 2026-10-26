# XOne V1 — Production Data-Load Procedure

**Status: designed and rehearsed on a disposable database. NOT executed against production and must not be without the owner's explicit written go-ahead for that run.** Nothing in this document authorizes a production run.

Rehearsal database: `xone_rc_promotion_verify` (clone of the local demo master data, project tables cleared). Evidence at the end.

## 0. Principles

1. **Additive and reconciliatory only.** No `DROP`, no `TRUNCATE`, no schema reset, no deleting users or reviews. Existing users, roles, departments, reviews and history are untouched (the rehearsal proves `User`/`Role`/`Department` checksums are identical after the load).
2. **`employeeId` is the identity.** A verified `employeeId → username` map is the only way a source row reaches a user. No fuzzy matching, no name matching, no defaults.
3. **Nothing is invented.** Missing email, username, department, manager or Staff Role is never guessed: that person is `DATA_REQUIRED` and their import stops. Other people continue.
4. **People decide leadership.** Development Managers, Team Leads and each assignment's responsible Team Lead are chosen by named humans.
5. **Fail closed.** Any missing condition below makes the importer refuse and write nothing.

## 1. Roles and approval checkpoints

| Role | Responsibility |
|---|---|
| Owner (approver) | Approves the change window, the source checksum, the identity map and the final go/no-go. Only the owner can authorize each gate marked **[APPROVAL]**. |
| Operator | Runs the commands. Never approves their own run. |
| Reviewer | Checks classification and reconciliation output independently. |

Checkpoints: **[A1]** source + identity map approved; **[A2]** dry-run reviewed; **[A3]** go for write; **[A4]** leadership choices approved; **[A5]** post-load reconciliation and browser smoke accepted; **[A6]** release decision.

## 2. Preconditions

- The additive Prisma migrations (F1 leadership, F2 scoring ownership, F3 leave) are applied (step 5) — or the load is on a release that already has them.
- `APP_TIMEZONE` is set to the **organization's approved IANA timezone** (the owner states it; nobody infers it) and `APP_URL` to the deployment's public URL.
- Master data is already in production: users, departments, staff roles, admin roles. The allocation load never creates users.
- The load runs from an operator workstation with **`NODE_ENV` not set to `production`** (the importer refuses `NODE_ENV=production` by design).
- Keep the private inputs out of git and chat: `scripts/data/main_allocation_migration.json` (source), the identity map, the onboarding file.

## 3. Source-data validation

1. Compute and record the source checksum: `shasum -a 256 scripts/data/main_allocation_migration.json` → this is `XONE_SOURCE_SHA256`. **[A1]** the owner approves that checksum; any later edit invalidates it and the importer refuses.
2. The importer validates structure before touching the database: exactly the nine portfolio projects, 87 accounted-for employees, `ASSIGN` rows at 100% with a project, non-assignment rows blank/0%, duplicates only for `MANUAL_SPLIT_REQUIRED`.
3. Bench, Unallocated and Exit Path are never projects.

## 4. Identity mapping (`employeeId` → username)

Build `identity-map.json` (`{"A1042": "raheel.rehman", …}`), one unique username per employee. The importer rejects unknown IDs and duplicate usernames.

Classify every source employee (read-only, safe on production; prints counts only):

```bash
DATABASE_URL=<target> XONE_EMPLOYEE_ID_MAP_FILE=identity-map.json \
XONE_ONBOARDING_FILE=onboarding.json XONE_CLASSIFICATION_OUT=.xone/backups/classification.json \
npx tsx --conditions react-server scripts/v1-classify-source.ts
```

| Class | Meaning | Action |
|---|---|---|
| `MATCHED` | Mapped to an active, non-suspended user | proceeds (assigned if the source says `ASSIGN`) |
| `NEW_USER_REQUIRED` | No account yet, onboarding data **complete** | an administrator creates the account in Admin → Users, then adds the mapping |
| `DATA_REQUIRED` | No account and onboarding data incomplete (needs `username`, `fullName`, `email`, `staffRole`, `reportsTo`, `department`) | **stopped**; someone supplies the data. Nothing is invented |
| `UNRESOLVED` | Mapped username missing, inactive/suspended, or shared by two employees | stopped; fix the mapping or the account |
| `EXIT_PATH` / `RESIGNED` / `TO_BE_ALLOCATED` | Matched, no assignment by policy | no assignment; the account lifecycle is **not** changed automatically |
| `MANUAL_SPLIT_REQUIRED` | Several projects, no percentages | no assignment; a person splits allocations later |

Unresolved new names in the source (people not in the prior master) are listed and **never** auto-created. Exit code 2 means "people need decisions", which is information, not an error. **[A1]** the owner approves the map and accepts the classification (including who is intentionally left out).

## 5. Change window, backup, migrations

1. **Window starts.** Announce; freeze administrative edits.
2. **Verify the target:** `select database()` equals the intended production database name; write it down as `XONE_EXPECTED_DB`.
3. **Backup:** `mysqldump --set-gtid-purged=OFF …` to a file outside the repository; record `shasum -a 256`. **Verify it** (size > 0, restorable into a scratch database, row counts match). This file and hash become `XONE_BACKUP_FILE` / `XONE_BACKUP_SHA256`. The importer requires the backup to be **less than 24 hours old**.
4. `npx prisma migrate status`, then `npx prisma migrate deploy` (all additive), then `npx prisma migrate diff … --exit-code` (0 = no drift).

## 6. Pre-load reconciliation

```bash
npx tsx --conditions react-server scripts/v1-reconcile.ts        # read-only, safe on production
```

Expected before the load: no blockers about identity/config. It is normal for project/ownership items to appear until steps 11–14. Confirm **exactly one active Head of Delivery** (the importer also enforces this) and read the master-data findings (staff without a manager, KPI template coverage, review period, Exit Path accounts still active, unresolved names). These are **decisions for people, never silently fixed**.

## 7. Dry run (production mode)

```bash
export DATABASE_URL=<target> NODE_ENV=development
export XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true MIGRATION_EFFECTIVE_DATE=YYYY-MM-DD
export XONE_EMPLOYEE_ID_MAP_FILE=identity-map.json
export XONE_PRODUCTION_DATA_LOAD=true XONE_EXPECTED_DB=<exact database name>
export APP_TIMEZONE=<approved IANA timezone> XONE_SOURCE_SHA256=<approved checksum>
XONE_MIGRATION_DRY_RUN=true XONE_MIGRATION_REPORT_PATH=.xone/backups/prod-dryrun.json \
  npx tsx --conditions react-server scripts/migrate-main-allocation.ts
```

The dry run already runs the production guard's identity checks (expected DB, timezone, source checksum, complete migrations, exactly one Head of Delivery, users present) and writes nothing. Review the report: `ASSIGNED` count, `MISSING_USER` (people to onboard), `NO_ASSIGNMENT`, `MANUAL_SPLIT_REQUIRED`, `FAILED` (must be 0). **[A2]** reviewer signs off.

## 8. Production guard (all conditions, all required)

The write is refused unless **every** one holds (`src/lib/migration/productionLoadGuard.ts`, unit-tested one condition at a time):

| # | Condition |
|---|---|
| 1 | `XONE_PRODUCTION_DATA_LOAD=true` |
| 2 | `XONE_EXPECTED_DB` equals the connected database name exactly |
| 3 | `APP_TIMEZONE` is a valid IANA timezone |
| 4 | `XONE_SOURCE_SHA256` equals the checksum of the source file actually read |
| 5 | Prisma migration history complete and clean |
| 6 | Users exist and **exactly one** active Head of Delivery (reconciliation pre-check) |
| 7 | `XONE_BACKUP_ATTESTED=true` **and** `XONE_BACKUP_FILE` exists, is non-empty, its SHA-256 equals `XONE_BACKUP_SHA256`, and it is < 24 h old |
| 8 | `XONE_OPERATOR_CONFIRM` is exactly `LOAD <database> <effective date>` typed by the operator |
| 9 | `XONE_DRYRUN_REPORT` is a production-mode DRY_RUN of this database and this source checksum and this effective date, < 24 h old, with zero `FAILED` |

In production mode the importer also: never renames an existing project; skips (and reports) people who are unmapped/missing/inactive instead of failing the whole load; blanks SMTP so nobody is emailed; is idempotent (a rerun reports `SKIPPED_EXISTING`). The demo-data write path keeps its own separate, unchanged guards. Rehearsed refusals (each wrote nothing): no production flags; wrong expected DB; no backup/dry-run/operator phrase; tampered source checksum.

## 9. Write import — **[A3] go for write**

```bash
export XONE_BACKUP_ATTESTED=true XONE_BACKUP_FILE=<backup.sql> XONE_BACKUP_SHA256=<sha256>
export XONE_OPERATOR_CONFIRM="LOAD <database> <YYYY-MM-DD>" XONE_DRYRUN_REPORT=.xone/backups/prod-dryrun.json
XONE_MIGRATION_DRY_RUN=false XONE_MIGRATION_REPORT_PATH=.xone/backups/prod-write.json \
  npx tsx --conditions react-server scripts/migrate-main-allocation.ts
```

Assignments are created through the validated Resource command, 100%, dated at the effective date. Every assignment starts with **no responsible Team Lead** (that is what steps 11–12 resolve). Compare `User`, `Role`, `Department` checksums with the pre-load values: they must be identical.

## 10. Onboard people who were `NEW_USER_REQUIRED`

Administrators create the accounts (Admin → Users) from **complete** onboarding data, add the mapping, re-run classification, and re-run the (idempotent) import for those people. `DATA_REQUIRED` people stay out until their data exists.

## 11. Development Managers and Team Leads — **[A4]**

In Admin → Projects the owner's named people are set: exactly one Development Manager and one to five Team Leads per project. A project turns ACTIVE only when both exist. Nothing is inferred.

## 12. Assignment Team Lead backfill

Admin → **Project readiness**: filter by project, tick assignments, **choose** each responsible Team Lead from that project's own Team Leads, apply. One transaction per assignment, audited (`RESOURCE_TEAM_LEAD_BACKFILLED`), never creates rows, refuses ended or already-owned assignments. Invalid owners (inactive / no longer on the project) go through Change Team Lead.

## 13. Performance prerequisites

- An **active KPI template for every scored Staff Role** (reconcile blocks otherwise).
- A **current Review Period**.
- The **Head of Delivery and every Team Lead who will score** have `canViewPerformanceDetail` on their Admin Role (reconcile blocks otherwise).

## 14. Post-load reconciliation — **[A5]**

```bash
APP_TIMEZONE=<tz> APP_URL=<url> npx tsx --conditions react-server scripts/v1-reconcile.ts
```

Required: **BLOCKER = 0**. WARNINGs are read one by one and accepted or fixed in writing. Real-data warnings that must be decided by a person, never auto-fixed: Exit Path/resigned accounts still active, unresolved names, staff without a reporting manager (their leave falls back to the Head of Delivery), manual-split people, missing SMTP.

## 15. Smoke, then release decision — **[A6]**

Run the smoke tests in `XONE_V1_RELEASE_RUNBOOK.md` section 10 as real personas. The owner records go/no-go.

## 16. Rollback

- **Nothing else has happened yet** (no leave, scores or approvals since the load): restore the verified backup into the same-named database, re-run `v1-reconcile.ts`, and confirm counts equal the backup counts.
- **After real use:** do not restore over live work. Fix forward: Change Team Lead, cancel scheduled moves, correct or release the specific assignments that were loaded (every loaded assignment carries the note `MAIN-ALLOCATION:<employeeId>:<project>`, so the exact set is queryable).
- The importer itself changes only projects (shells) and assignments; it never edits users, so user-level rollback is not needed.

## Rehearsal evidence — `xone_rc_promotion_verify`

| Step | Result |
|---|---|
| Backup | 133 kB dump, SHA-256 recorded and verified by the guard |
| Pre-load reconcile | 2 real-data BLOCKERs surfaced (no KPI templates for 18 roles; Head of Delivery lacked the scoring capability) |
| Classification (3 mappings removed on purpose) | 73 MATCHED, 3 DATA_REQUIRED, 5 EXIT_PATH, 4 TO_BE_ALLOCATED, 1 RESIGNED, 1 MANUAL_SPLIT_REQUIRED |
| Refusals | 4 incomplete invocations refused, 0 rows written |
| Dry run (production mode) | 71 ASSIGNED, 3 MISSING_USER, 12 NO_ASSIGNMENT, 2 MANUAL_SPLIT_REQUIRED, 0 FAILED, no writes |
| Write | same counts; `User`/`Role`/`Department` checksums identical |
| Rerun | 71 SKIPPED_EXISTING (idempotent) |
| Leadership + backfill | 67 assignments backfilled by fixture, remaining CAB/DIB/MMG completed; 9/9 READY |
| Post-load reconcile | **BLOCKER 0**, 4 documented WARNINGs (staff without manager, Exit Path accounts, unresolved names, SMTP not configured in the rehearsal) |
| Smoke | HTTP sweep of 7 personas clean; Employee/Team Lead denials hold; Team Lead scored an employee in the browser |
