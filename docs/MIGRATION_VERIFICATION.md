# Migration Verification

Run migration verification only against a disposable MySQL database whose actual URL path database name starts with `xone_verify_`. The script also requires `XONE_MIGRATION_VERIFY=true` and an explicit `NODE_ENV=development` or `test`.

## Fresh database

1. Create an empty disposable database such as `xone_verify_fresh`.
2. Export its `DATABASE_URL`, set `NODE_ENV=development`, and set `XONE_MIGRATION_VERIFY=true`.
3. Run `bash scripts/ops/verify-migrations.sh`.
4. Confirm `User.sessionVersion`, P1 review/template fields, and P3 `bootstrapKey` / notification `idempotencyKey` columns and unique indexes exist.

## Upgrade database

1. Restore a pre-remediation representative backup into a separate disposable database such as `xone_verify_upgrade`.
2. Back up that disposable instance before applying migrations.
3. Run the same script and smoke-test root handling, historical review/template records, and notification uniqueness.
4. On failure, restore the disposable backup; production recovery requires a verified backup and staged retry.

The script parses the actual database name and rejects production or unset environment mode. It is preparation only: no migration has been run in this workspace.
