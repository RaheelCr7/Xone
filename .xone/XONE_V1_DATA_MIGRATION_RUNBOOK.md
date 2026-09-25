# XOne V1 — Data Migration Runbook

Scope: getting real people, projects, allocations and leadership into XOne so that every V1 workflow (Resource, Performance scoring ownership, Leave) works. This runbook was rehearsed end to end on the disposable database `xone_f4_verify` (see "Rehearsal evidence"). **Nothing here is run against production without the owner's explicit, per-instance consent.**

## 0. Rules that never bend

- Every destructive, reset or import tool refuses to run without explicit flags, prints the database name, and (for writes) refuses non-local hosts. Do not weaken these guards to "make a run go through".
- Take a backup first and record its checksum. No backup, no change.
- Dry run first, read the report, then write.
- People are identified by employee ID (mapped to a unique username) only. Names are never used to match, and **new or unresolved names are never auto-created**.
- Nobody is guessed into a leadership role. Development Managers, Team Leads and each assignment's responsible Team Lead are chosen by a person.
- The main allocation is the source of truth for current project allocation. The old August allocation column is never restored.

## 1. Preconditions

| Item | Check |
|---|---|
| Target database | Local/staging first. Confirm with `select database()`; the import script also prints it. |
| Environment | `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `APP_URL`, `APP_TIMEZONE` (IANA name, e.g. `Asia/Karachi`), SMTP (optional), AI (optional). |
| Source data (private, git-ignored) | `scripts/data/main_allocation_migration.json` and `scripts/data/main_allocation_identity_map.json` (employee ID → username, exactly one entry per source employee). These contain personal data: keep them out of git and out of chat. |
| Portfolio | Exactly nine project shells: ARTEA, CB_BANK, MAURITANIA, MMG, CFG, CAB, WIFAK, SUPPORT, DIB. Bench, Unallocated and Exit Path are **not** projects. |

## 2. Backup

```bash
mkdir -p .xone/backups
mysqldump --set-gtid-purged=OFF -u <user> -p <database> > .xone/backups/<database>-$(date -u +%Y%m%dT%H%M%SZ).sql
shasum -a 256 .xone/backups/<database>-*.sql        # record the hash next to the file
mysql -N -e "select 'users',count(*) from User; select 'projects',count(*) from Project; select 'assignments',count(*) from ProjectResourceAssignment; select 'reviews',count(*) from WeeklyScore" <database>   # record counts
```

`.xone/backups/` is git-ignored: backups contain credentials and personal data.

## 3. Schema migration

```bash
npx prisma migrate status            # must list only known migrations
npx prisma migrate deploy            # additive migrations only (F1 leadership, F2 scoring ownership, F3 leave)
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code   # 0 = no drift
```

Rehearsal result: F1 → F3 migrations apply cleanly on a clone with every pre-existing table checksum unchanged except `AdminRole` (two new capability columns). F4 adds **no** schema change.

## 4. Master data restore

Users, departments, staff roles, admin roles, designations and skills come from the approved master export (restored with session versions incremented so old cookies stop working). Verify afterwards:

```bash
npx tsx --conditions react-server scripts/v1-reconcile.ts        # read-only; expect users/hierarchy PASS
```

Required by V1, easy to miss:

1. **Exactly one active user whose Staff Role is top-of-hierarchy** (Head of Delivery). Zero or two breaks shared-resource scoring and the leave fallback approver.
2. **An active KPI template for every scored Staff Role.** Without one nobody in that role can be scored (reconcile reports these as BLOCKERs).
3. **A current Review Period** (Performance admin → Review Periods).
4. **Scoring owners can open scoring work**: the Head of Delivery and every active Team Lead need `canViewPerformanceDetail` on their Admin Role. Ownership alone does not open the pages.

## 5. Project creation and main allocation import

The import creates the nine project shells (status PLANNED) and assigns single-project people through the validated Resource command. Policy (unchanged in F4):

| Source action | Result |
|---|---|
| Known single-project resource | assigned at 100% from the effective date |
| To Be Allocated / Exit Path / Resigned | no assignment |
| Missing from the main allocation | Bench (derived) |
| New / unresolved names | reported, **not created** |
| Multi-project without percentages | `MANUAL_SPLIT_REQUIRED`: split by a person later |

Dry run (writes nothing):

```bash
XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true XONE_MIGRATION_DRY_RUN=true MIGRATION_EFFECTIVE_DATE=YYYY-MM-DD \
XONE_EMPLOYEE_ID_MAP_FILE=scripts/data/main_allocation_identity_map.json \
XONE_MIGRATION_REPORT_PATH=.xone/backups/import-dry.json \
npx tsx --conditions react-server scripts/migrate-main-allocation.ts
```

Write mode is deliberately fenced: it only runs against a local host, and only for the confirmed local reset database or a disposable `xone_verify_main_allocation_preflight` / `xone_f4_*` database, with `XONE_DUMMY_DATA=true` (demo data), a complete 87-entry identity map, a verified backup manifest and a clean, complete migration history. Bulk import never emails anyone (SMTP is blanked for the run) but does write in-app notifications and audit rows.

> **Production load is not covered by this script by design.** Loading real people into production needs a separately approved, supervised procedure (verified identity mapping for the real employees, a production-specific guard, backup attestation). Do not relax the guards above to do it; request the tooling change explicitly.

Expected on the rehearsal data: 9 projects, 74 assignments, 12 no-assignment rows, 2 manual splits, 11 unresolved names reported and not created; `User`, `Role` and `Department` checksums identical before and after.

## 6. Project leadership setup

For each project an administrator (canManageProjectTeams / canEditProjects) sets, in **Admin → Projects → project**:

- one **Development Manager**;
- one to five **Team Leads** (project teams).

A project becomes operationally ACTIVE only when both exist. Nothing is inferred: not the first Team Lead, not the Development Manager, not the organizational manager, not the Head of Delivery.

## 7. Assignment Team Lead backfill

Imported assignments have **no responsible Team Lead**, so F2 cannot score single-project people until one is chosen for each.

1. Open **Admin → Project readiness**. Each project shows READY or BLOCKED with the exact blockers and the list of assignments missing a responsible Team Lead.
2. Filter to a project, tick the assignments, **choose a Team Lead for each** from that project's own Team Leads, and apply.
3. The change is one transaction per assignment, audited with before/after (`RESOURCE_TEAM_LEAD_BACKFILLED`), never creates a new assignment row, refuses ended assignments and refuses assignments that already have an owner (those go through Change Team Lead, which keeps history). Failures are reported per assignment without stopping the rest.
4. Assignments whose Team Lead is inactive or no longer leads the project are listed as "invalid": change them with Change Team Lead on the project page.

Needs `canEditAssignment`. Management sees readiness read-only.

## 7a. People who are not yet onboarded

`unresolved_new_resources` and Exit Path people are reported by `v1-reconcile.ts` as WARNINGs. Onboarding a new person is an administrator's decision; exit-path accounts should be deactivated by an administrator when appropriate. The import does neither.

## 8. Verification

```bash
npx tsx --conditions react-server scripts/v1-reconcile.ts          # exit code 1 when any BLOCKER exists
npx tsx --conditions react-server scripts/v1-reconcile.ts --json > .xone/backups/reconcile.json
```

Release gate: **BLOCKER 0.** Typical blockers and their fix:

| Blocker | Fix |
|---|---|
| Active project missing Development Manager / Team Lead | Section 6 |
| N assignments need a responsible Team Lead | Section 7 |
| Unscored people without a resolvable owner | usually the line above, or a missing Head of Delivery |
| Staff roles without an active KPI template | Performance admin |
| Head of Delivery / Team Lead cannot open scoring work | add `canViewPerformanceDetail` to their Admin Role |
| More than one Head of Delivery | leave exactly one active top-of-hierarchy user |

Also run the count comparison from section 2 and confirm that users, roles, departments and reviews are unchanged.

## 9. Rollback

- Data-only problem after import, before anyone has worked in the system: restore the backup taken in section 2 into an empty database of the same name and re-run the checks.
- Schema problem: migrations are additive; do not run `migrate reset`. Restore the backup instead.
- After users have started working (leave requests, scores, approvals), do **not** restore over the top: correct forward (Change Team Lead, cancel scheduled moves) so that nobody's work is lost.

## Rehearsal evidence (disposable `xone_f4_verify`, cloned from the local demo database)

1. Clone; clear project tables; dry run: 9 projects / 74 assign / 12 no-assignment / 2 manual splits, zero writes.
2. Write import: 74 assignments created through the validated command, all with no responsible Team Lead; `User`, `Role`, `Department` checksums unchanged.
3. Leadership + backfill (fixture standing in for the administrator's choices): 70 assignments backfilled; CAB (no Development Manager), DIB (no Team Lead) and MMG (2 assignments) left BLOCKED on purpose.
4. Browser remediation as Resource Manager and Super Admin: MMG backfilled through the UI (choosing a Team Lead was mandatory), CAB got its Development Manager and its two assignments, DIB got a Team Lead → 9 of 9 READY.
5. `v1-reconcile.ts`: 5 BLOCKERs before remediation, 0 after; remaining WARNINGs were the expected onboarding/exit-path/timezone items.
