# XOne Vercel deployment record — 2026-09-25

## State

The current workspace was deployed as a **staged Production-target Vercel deployment** using `vercel deploy --prod --skip-domain --yes`. It is built and reachable at [the staged deployment](https://kpi-scorecard-9omyo1mxu-team-x-28eb.vercel.app), ID `dpl_9FfEbYxzFksybnEcjFxoH6YhUZw1`. It has **not** been promoted to the main production alias.

The earlier deployment `dpl_HeXnrSiVEVLRpaXaJz9Vc9MrrXHy` remains the live target of `kpi-scorecard-rho.vercel.app`, `kpi-scorecard-team-x-28eb.vercel.app`, and `kpi-scorecard-raheelrm9-7483-team-x-28eb.vercel.app`. Vercel unexpectedly assigned the team alias during staging despite `--skip-domain`; it was immediately restored with `vercel alias set`, and `vercel alias ls` confirmed all three aliases again point to the earlier deployment.

## Packaging and verification

- The linked project is `team-x-28eb/kpi-scorecard`, project ID `prj_qSqitQez2CuERYyHixAGAnL1CC1J`. Project settings use Node.js 24.x, Next.js, and the default `npm run build` command.
- Added `postinstall: prisma generate` because the Prisma 7 client is generated into ignored `src/generated/prisma`; the Vercel install log confirmed generation succeeded. A [Vercel dry run](https://vercel.com/docs/deployments/vercel-ignore) selected 295 files (4,881,395 bytes) with upload path/hash digest `411c11e225d3bec7e1af951eabe0cbea6a1a3b361b902ed4de0047fb7fc712fa`. The `.vercelignore` allowlist excluded local `.env`, backups, migration data, reports, and assistant files.
- Vercel remotely ran the normal Turbopack `npm run build`: compiled successfully, TypeScript passed, and all 42 static pages generated. Deployment status is READY. This closes the *build-on-intended-platform* question from RC1, although it does not close the other release gates.
- Read-only staged `/login` smoke returned HTTP 200, rendered the login form, and showed no application/database error. This proves that the staged runtime can read the Vercel-configured database for that route; it does not prove every current schema migration is applied or all authenticated workflows work. The existing live `/login` also returned HTTP 200 before staging. A recent staged error-log query returned no errors.
- Local final checks after the packaging changes: Prisma generation, application/test TypeScript, ESLint, 362 tests, and webpack build passed.

## Remaining production constraints

- The linked Vercel project has Production variables (`DATABASE_URL`, `DATABASE_SSL`, `SESSION_SECRET`, `CRON_SECRET`, and SMTP settings) but **no Preview variables**. Sensitive variable values are intentionally not retrievable through the CLI. No Preview deployment was made, and no database secrets were printed or copied into this record.
- The RC1 report remains **NOT READY**: live SMTP delivery, real AI-provider integration, and parts of the six-persona browser matrix are still open. The staged build did not run them.
- The earlier accepted topology was **single app instance**. [Vercel Functions scale across instances](https://vercel.com/docs/functions/concurrency-scaling), while XOne login and AI throttles use process-local maps. A Production alias promotion would therefore change the accepted rate-limiting assumption; a shared limiter or an explicit revised release decision is needed.
- The staged deployment uses Production settings and its unique URL should be treated as a test endpoint against the Production database. Do not use it for mutating tests without an approved test data plan. Vercel cron jobs target the current Production deployment URL; no cron route was called during this validation.
- The uploaded candidate came from a dirty local worktree, not an immutable RC commit. The source SHA manifest from the prior RC1 report does not cover these two packaging edits. A clean release artifact remains outstanding.

## Promotion

The owner chose **keep staged until the release blockers close**. No production-domain promotion was performed. A fresh `vercel alias ls` after that decision confirmed all three live XOne aliases still point to `dpl_HeXnrSiVEVLRpaXaJz9Vc9MrrXHy`. The staged deployment can be promoted with `vercel promote dpl_9FfEbYxzFksybnEcjFxoH6YhUZw1` only after the outstanding release and topology decisions are resolved. The prior live deployment ID is recorded above for rollback planning.
