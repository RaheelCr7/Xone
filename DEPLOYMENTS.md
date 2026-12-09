# Production deployments

Production runs on Vercel (project `kpi-scorecard`, URL https://kpi-scorecard-rho.vercel.app) against the TiDB
database `kpi_scorecard`. Nothing is deployed without the owner's explicit say-so.

## Currently live

| | |
|---|---|
| Deployment | `dpl_2hBzQAdmzgpyrc3wXj8APq6E1ubV` |
| Deployed | 2026-12-09 14:14 UTC (`vercel --prod` from branch `vercel-production`, clean tree) |
| Alias | `kpi-scorecard-rho.vercel.app` |
| Git commit | `a0b8980` = `b1f9a44` (resource optimization) + `5063c3e` (`feature/admin-assign-leave`) + `2811052` (`feature/xd-branding`), merged on `vercel-production` |
| Database | All 50 migrations applied (schema up to date; `20261209120000_admin_assign_leave` added `canManageLeave` and the Maternity leave type). Legacy `AdminRole` permissions were carried onto the 18 staff `Role` rows the same day (Role table only; no `User` row changed; audit action `STAFF_ROLE_PERMISSIONS_MERGED`). Backups: `.xone/backups/kpi_scorecard-20261209T124125Z.sql.gz` (before the morning release), `.xone/backups/kpi_scorecard-20261209T141047Z.sql.gz` (before the leave migration), role snapshot `.xone/backups/role-permissions-before-1796823377638.json`. |

Follow-up for the owner: user 680 ("Human Resource") has no staff role and therefore no admin access until one is assigned in Administration → Employee Roles.

> Note: Homebrew `mysqldump` 9.x cannot connect to TiDB (missing `mysql_native_password` client plugin), so `scripts/ops/backup-db.sh`
> fails against production. The 2026-12-09 backup was taken with a one-off Node script over the `mariadb` driver.

## How we deploy from now on

So that every production deployment can be traced to an exact commit:

1. Get the owner's approval to deploy, and confirm the production database already has every migration the code needs.
2. Make sure the work is committed. Create or update the branch `vercel-production` from the reviewed commit
   (`git switch -C vercel-production <commit>`), with a clean working tree.
3. Deploy from that branch (`vercel --prod`), then add a row below with the deployment ID, date and the full commit SHA.
4. Push `vercel-production` so GitHub shows exactly what is live.

## History

| Deployment | Date (UTC) | Commit | Notes |
|---|---|---|---|
| `dpl_96Lx8NRCLLvjhwXevYHBmC8yYUxf` | 2026-10-02 07:57 | none (uncommitted folder) | Isolation-level hotfix |
| `dpl_GvVBfsj7coQLXfQ8xAERWnCfPCD3` | 2026-12-09 13:37 | `b1f9a44` | Resource optimization release: units, HR fields, service-desk views, PMO milestones/risks, leadership bookings, staff-role permissions, department and profile visibility. 12 migrations applied first; permissions carried onto staff roles. |
| `dpl_2hBzQAdmzgpyrc3wXj8APq6E1ubV` | 2026-12-09 14:14 | `a0b8980` | Rebrand to XD Resource Portal (Xpert Digital logo, favicon, palette) and "record leave for others" for Super Admin / `canManageLeave` holders, with the Maternity leave type. Migration `20261209120000_admin_assign_leave` applied first. |

## Office server (192.168.1.45)

A second, internal deployment runs on the company server at https://192.168.1.45 (name `xd.resourceportal.com`, needs an office DNS record).
It is deployed from this Mac with `deploy/redeploy.sh`, not from Vercel, and has its own MySQL database (copied from the local database on
8 Oct 2026). See `deploy/SERVER-GUIDE.md` for DNS, the certificate file, backups and day-to-day commands.

| Deployed | Method | Commit | Notes |
|---|---|---|---|
| 2026-10-08 | `deploy/redeploy.sh` | uncommitted working tree on branch `local` at the time | First install; AI and email left off |

The nearest commit to that tree is tagged `office-2026-10-08` (`75613b6`). Since the Phase 0 cleanup, `deploy/redeploy.sh` backs up
the database first, builds into an idle slot, applies migrations, switches, and rolls back on a failed health check. It prints the
deployed commit; record it here after each deploy. Pending on the office server: migrations 4 to 6 from the list above.
