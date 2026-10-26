# Scripts

Run from the repository root with `npx tsx <path>` (TypeScript), `node <path>` (.mjs/.cjs) or `bash <path>` (.sh).
Scripts that touch the database read `DATABASE_URL` from the environment or `.env`; the ones that load the app's own
server modules need `--conditions react-server` (their header comments say so).

| Folder | What lives here | Safe to run against production? |
|---|---|---|
| `ops/` | Day-to-day operations: `backup-db.sh` (logical dump with checksum and retention), `verify-migrations.sh` (apply the migrations to a throwaway database), `check-db-connect.mjs`, `db-compare.mjs`, `who-is-admin.mjs`, `make-super-admin.ts`, `v1-reconcile.ts` and `v1-classify-source.ts` (data reconciliation reports) | Yes, they only read or write what their name says |
| `import/` | One-off data loads and migrations: the TiDB cluster copy, `copy-local-to-prod.mjs` (**replaces every table in the target**), the main-allocation and real-allocation imports, employee import, title and hierarchy fixes, `create-hr-user.ts`. `import-users.ts` is git-ignored because it holds real people's data | Only deliberately, with a fresh backup; read the header of each first |
| `demo/` | Demo and verification seeding (`reset-demo-org.ts`, demo projects and developers, the F1–F4 browser seeds) | No: they create or reset demo data |
| `archive/` | Harnesses from past release validation (AI stub, SMTP sink, rate-limit workers, live AI check). Kept for reference | n/a |
| `data/` | Input files for the imports; mostly git-ignored because they contain real names | n/a |

The seeds wired into `package.json` (`npm run db:seed`, `npm run db:seed:rm`) live in `prisma/`, not here.
