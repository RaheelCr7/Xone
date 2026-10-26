# XOne main-allocation adapter

The ZIP's README and reconciliation report are preserved in this directory. The wired script is `scripts/import/migrate-main-allocation.ts`; its source is `scripts/data/main_allocation_migration.json`.

The current XOne `User` model has no `employeeId` field. The adapter therefore requires an explicit JSON object from each source employee ID to an **existing, unique username**, supplied through `XONE_EMPLOYEE_ID_MAP_FILE`. Example shape (illustrative only, not a real identity assertion):

```json
{ "A0000": "verified-existing-username" }
```

The adapter does not match names, create users, or alter account lifecycle. Keep a real mapping in `scripts/data/main_allocation_identity_map.json`, which is gitignored, and verify it against the authoritative employee master. No **real** mapping has been supplied. The current file maps the 87 source IDs to clearly synthetic `demo_` accounts created by `scripts/demo/seed-main-allocation-dummy.ts`; it must never be mistaken for an authoritative employee mapping.

The dry run requires an explicit effective date even though it makes no project or assignment writes. Run it only against a verified local database:

```bash
NODE_ENV=development NODE_OPTIONS=--conditions=react-server \
XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true XONE_MIGRATION_DRY_RUN=true \
MIGRATION_EFFECTIVE_DATE=<approved-YYYY-MM-DD> \
XONE_EMPLOYEE_ID_MAP_FILE=scripts/data/main_allocation_identity_map.json \
npx tsx scripts/import/migrate-main-allocation.ts
```

The CLI `react-server` condition lets the server-side resource services load in Node. Write mode requires an intact backup manifest and both matching backup hashes, a complete exact mapping of all 87 IDs, and `XONE_DUMMY_DATA=true` for this demo. The active local database also requires `XONE_RESET_VERIFIED=true`; the exact disposable preflight database instead requires `XONE_MIGRATION_VERIFY=true`. It blocks before any project or assignment write if a mapped user is missing or a safe assignee is inactive/suspended. Assignment creation uses `createAssignment`, which performs capacity, lifecycle, audit, and transaction checks. The stable migration reference is stored in assignment notes for idempotent reruns. XOne represents Project Role as the assignment's `projectRole` string; there is no ProjectRole table. Bulk write disables SMTP delivery because the migration instruction does not authorize sending 74 emails; service-created in-app notifications and audits remain.

The package's two A1458 manual-split rows, 11 unresolved names (12 project references), and three non-person placeholders remain report-only. The disposable preflight has 74 service-created assignments using a **provisional test date only**. The current local database must not be reset or written until the user provides the distinct effective date requested for it.
