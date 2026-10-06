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

### What differs between live and the `local` branch

70 source files changed after this deployment. The biggest user-visible differences: Units, the Departments, Users
and Projects tile screens, the Resources menu and Overview, the unit-wise Excel report, the login redesign, and the
employee number, employment type, joining date and grade fields.

Database: production does **not** have these migrations yet, so the code on `local` must not be deployed until they
are applied there:

1. `20261005090000_units`
2. `20261006090000_employee_hr_fields`
3. `20261006100000_user_joining_date`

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
