# XOne Main Allocation Migration Package

This package supersedes the earlier allocation package.

## Source of truth

The main allocation matrix supplied by the user is authoritative. The earlier 87-person table is used only as the employee master for:

- employeeId
- normalized employee name
- Channel
- August rating metadata
- explicit designation

The old August project assignment is NOT carried forward.

## Important policies

1. Match employees only by `employeeId`.
2. Do not auto-create names that exist only in the new matrix.
3. Do not assign prior-master employees absent from the main matrix; leave them Bench.
4. `To Be Allocated`, `Exit Path`, and explicit `Resigned` entries receive no active project assignment.
5. Do not infer allocation percentages for a person listed under multiple projects.
6. Do not interpret parenthetical dates without an explicit business definition.
7. Do not convert August rating into KPI.
8. Create all 9 project shells even if they have zero immediately safe assignments.
9. Use XOne's validated Resource assignment command/service—never raw Prisma inserts.

## Repository wiring

Copy:

- `main_allocation_migration.json` -> `scripts/data/main_allocation_migration.json`
- `migrate-main-allocation.ts` -> `scripts/import/migrate-main-allocation.ts`

Then wire the adapter layer to the current XOne repository:

- `findUserByEmployeeId`
- `upsertProjectByCode`
- `ensureProjectRole`
- `findEquivalentAssignment`
- `createValidatedAssignment`

## Execution

The script intentionally requires an explicit effective date because the source's parenthetical dates are semantically ambiguous.

Dry run:

```bash
XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true \
XONE_MIGRATION_DRY_RUN=true \
MIGRATION_EFFECTIVE_DATE=2026-09-24 \
npx tsx scripts/import/migrate-main-allocation.ts
```

Only after reconciling the dry-run report:

```bash
XONE_ALLOW_MAIN_ALLOCATION_MIGRATION=true \
XONE_MIGRATION_DRY_RUN=false \
MIGRATION_EFFECTIVE_DATE=2026-09-24 \
npx tsx scripts/import/migrate-main-allocation.ts
```

A write run will deliberately stop with a manual-review blocker while Ghulam Dastageer's WIFAK/DIB allocation split is unresolved.
