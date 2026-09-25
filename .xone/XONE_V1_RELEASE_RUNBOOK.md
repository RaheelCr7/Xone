# XOne V1 — Release Runbook

**Production execution is not part of F4.** This runbook describes what to do when the owner explicitly authorizes a release. Do not deploy, migrate or import against production without that authorization for that specific run.

## 1. Go / no-go checklist

- [ ] `.xone/XONE_V1_F4_CONSOLIDATION.md` verdict reviewed and every listed condition accepted or closed.
- [ ] Quality gates green on the release commit: `npx tsc --noEmit --incremental false`, `npx tsc -p tsconfig.test.json --noEmit`, `npx prisma validate`, `npm run lint`, `npm test`, `npm run test:db` (disposable DB), `npm run build`, `npm run build -- --webpack`.
- [ ] Live AI provider and live SMTP validated with the deployment's real credentials (only if those features are being switched on).
- [ ] `scripts/v1-reconcile.ts` reports **BLOCKER 0** against the target database (read-only; safe to run in production).
- [ ] A named person owns rollback.

## 2. Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | MySQL/TiDB. Confirm the database name before anything else. |
| `SESSION_SECRET` | yes | Rotating it signs everybody out. |
| `CRON_SECRET` | yes for reminders | Authenticates the reminder cron route. |
| `APP_URL` | yes | Public base URL used in email links. **Without it emails link to the built-in default host.** |
| `APP_TIMEZONE` | recommended | IANA timezone of the organization, e.g. `Asia/Karachi`. See section 3. |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASSWORD` `SMTP_FROM` | optional | Unset = notifications stay in-app only. |
| `AI_ENABLED` `AI_PROVIDER` `AI_MODEL` `AI_API_KEY` `AI_BASE_URL` `AI_TIMEOUT` `AI_MAX_TOKENS` | optional | `AI_ENABLED=true` in production also requires a healthy provider config; the mock provider must not be used. Never log the key. |

## 3. Organization timezone (`APP_TIMEZONE`)

XOne has one business timezone, not one per user. When `APP_TIMEZONE` is set, the process timezone is pinned at server start so every "today" agrees: leave calendar days and availability, review-period boundaries, assignment effective and release dates, forecast horizons and Attention due dates. Historical stored instants are unchanged. An invalid value is logged and ignored (the server timezone is used), and reconcile flags a missing or invalid value. On Vercel set it as an ordinary environment variable.

## 4. Pre-deploy backup

Follow section 2 of the data migration runbook (dump, checksum, counts). Store the dump outside the repository. Confirm you can read it back.

## 5. Database migration

```bash
npx prisma migrate status
npx prisma migrate deploy          # F1 leadership, F2 scoring ownership, F3 leave; F4 adds none
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

All are additive. Applying F3 seeds five leave types (Annual, Sick, Casual, Unpaid, Other) and adds `canViewAllLeave` / `canManageLeaveTypes` to Admin Roles (off by default): grant them deliberately.

## 6. Root attestation

After the migration confirm, in **Admin → Users**, that at least one active Super Admin exists and can sign in, and that no delegated administrator can reset, suspend or remove a Super Admin (this is enforced in code and covered by tests; the attestation is that the right people hold root).

## 7. Project leadership readiness, resource import, Team Lead backfill

Follow sections 5–7a of `XONE_V1_DATA_MIGRATION_RUNBOOK.md`. Order matters: import → leadership → Team Lead backfill → scoring capability for owners → KPI templates → review period.

## 8. Verification script

```bash
npx tsx --conditions react-server scripts/v1-reconcile.ts
```

Read-only. Exit code 1 means at least one BLOCKER. Do not release with a BLOCKER; WARNINGs are read and accepted or fixed.

## 9. Build and deploy

```bash
npm ci
npx prisma generate
npm run build            # Turbopack (default)
npm run build -- --webpack   # must also succeed
```

Deploy with the platform's normal flow (see `.xone/XONE_VERCEL_DEPLOYMENT.md`). Never deploy from a working tree with uncommitted changes: build from the tagged commit.

## 10. Smoke tests (in this order, as real personas)

1. Log in as Super Admin → **Project readiness** shows 9 projects and the expected state.
2. Employee → **Home** shows project, Team Lead, Development Manager, availability, performance status; admin URLs are refused.
3. Team Lead → **My scoring work** lists only owned people; score one; Attention count drops.
4. Head of Delivery → shared resources appear in scoring work.
5. Manager → **Leave Approvals**; approve a test request; the employee's availability changes.
6. Resource Manager → Overview, Allocation Board, assign with an approved-leave overlap shows the notice but succeeds.
7. Management → Management 360 shows shared / on-leave / blocked-project / missing-Team-Lead tiles and no leave reasons anywhere.
8. Ask XOne (if enabled) → "Who is on leave today?" returns only authorized people, no reasons.
9. Send one Leave, one Performance and one Resource event with SMTP on; confirm delivery, links and no reason text.
10. Run `v1-reconcile.ts` again: BLOCKER 0.

## 11. Rollback

- **Before anyone has worked in the system**: redeploy the previous build and restore the section 4 backup.
- **After real use**: redeploy the previous build only if it is schema-compatible (F1–F3 migrations are additive, so an older build ignores the new columns); do **not** restore the old database over new leave requests, scores or approvals. Correct data forward instead.
- AI or SMTP problems: unset `AI_ENABLED` / the SMTP variables; the rest of XOne is unaffected (AI is independent; notifications fall back to in-app).

## 12. Post-deploy reconciliation

Within the first day and again after the first scoring period: run `v1-reconcile.ts`, compare counts with the backup counts, review the audit log for `RESOURCE_TEAM_LEAD_BACKFILLED`, `LEAVE_*` and `SCORE_MANAGEMENT_OVERRIDE` entries, and confirm reminder emails reach the score owner and nobody else.
