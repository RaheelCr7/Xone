# Production deployments

Production runs on Vercel (project `kpi-scorecard`, URL https://kpi-scorecard-rho.vercel.app) against the TiDB
database `kpi_scorecard`. Nothing is deployed without the owner's explicit say-so.

## Currently live

| | |
|---|---|
| Deployment | `dpl_96Lx8NRCLLvjhwXevYHBmC8yYUxf` |
| Deployed | 2026-10-02 07:57 UTC (CLI deploy of the working folder, not from a git commit) |
| Alias | `kpi-scorecard-rho.vercel.app` |
| Inspector | https://vercel.com/team-x-28eb/kpi-scorecard/96Lx8NRCLLvjhwXevYHBmC8yYUxf |
| What it was | The isolation-level hotfix (TiDB init SQL) on top of the 1 Oct "deploy everything" build |
| Git commit | None. This deployment pre-dates committing, so its source can't be reproduced exactly from git. |

> The next Vercel deploy must follow the branch process below so that it has a commit. Until then this row is the only record of what is live.

### What differs between live and the `local` branch

70 source files changed after this deployment. The biggest user-visible differences: Units, the Departments, Users
and Projects tile screens, the Resources menu and Overview, the unit-wise Excel report, the login redesign, and the
employee number, employment type, joining date and grade fields.

Database: production does **not** have these migrations yet, so the code on `local` must not be deployed until they
are applied there:

1. `20261005090000_units`
2. `20261006090000_employee_hr_fields`
3. `20261006100000_user_joining_date`
4. `20261015100000_service_desk_capabilities`
5. `20261015100100_service_desk_identity_views`
6. `20261026120000_query_indexes` (indexes only; safe to apply while the old code runs)

Vercel's file listing for this deployment is incomplete, so only 12 changed files could be matched exactly
(`prisma/schema.prisma`, `src/components/{DownloadMenu,Nav,ProjectsList,SidebarShell,UsersListClient}.tsx`,
`src/lib/{adminNav,resourceBoard,resourceProjects,resourceRequests,resourceSheet}.ts` and the `resourceSheet` test).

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
