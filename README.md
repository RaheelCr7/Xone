# XD Resource Portal (kpi-scorecard)

The XD Resource Portal is Xpert Digital's internal portal: weekly KPI scorecards and performance reviews, project resource allocation and
forecasting, leave, skills, concerns and an AI assistant over all of it. It is a Next.js 16 app on MySQL via Prisma.

## Staff roles and permissions

Use **Administration → Employee Roles** to create or edit a role, select its permissions, and assign employees from any department.
The **View employee profiles** permission adds a read-only profile button on resource pages, limited by resource visibility. **Manage employees** retains full profile access.
Resource visibility can be personal, assigned projects only (including leadership and valid upcoming assignments), or all resources. Department visibility can be disabled, own department only, or all departments; editing remains a separate permission.
Employees inherit access from their employee role on the next request. Changing a role does not move employees between departments.
Deleting an assigned role requires selecting a replacement employee role; reassignment and deletion happen together, including inactive employees.
Roles with protected template, review, or request history cannot be deleted. Super Admin accounts retain explicit unrestricted access.

The former separate permission-role screen redirects to Employee Roles. Legacy AdminRole rows are retained for history but no longer grant portal access.
For an existing local database, apply migrations and run `npx tsx scripts/merge-staff-role-permissions.ts --apply` once; the script backs up role mappings and refuses conflicting permissions or repeat application.

## Run it locally

Requirements: Node 22 (`.nvmrc`), MySQL 8.x (Homebrew `mysql` is fine), npm.

```bash
cp .env.example .env            # then fill in DATABASE_URL and SESSION_SECRET (openssl rand -base64 32)
npm ci                          # also generates the Prisma client
npx prisma migrate deploy       # creates the schema in the database named in DATABASE_URL
npm run db:seed                 # optional: sample org, projects and scores
npm run dev                     # http://localhost:3000 — the first visit creates the first admin account
```

Everything else in `.env.example` is optional (email, AI, the cron secret, error webhook) and documented inline.

## PMO workspace

Open **Resources → PMO workspace** (`/resources/pmo`) to manage the portfolio alongside the existing resource tools.
Choose a reporting period of up to 183 calendar days, then use these views:

- **Project portfolio:** current and period headcounts, shared people, planned and leave-adjusted contribution days,
  retained contribution percentage, visible staffing demand, and delivery warnings. Open a project to add or update
  milestones and risks, including severity, status, and mitigation.
- **Resource register:** people, skills, project allocations and dates, shared status, leave, contribution, and free capacity.
- **Weekly capacity:** peak daily allocation per week, free working days, and days off. Peaks above 100% flag conflicts.
- **Leave impact:** approved absences and their effect on each project assignment. Employees submit their own leave
  through **Add my leave**; existing team-calendar and approval workflows remain available.
- **What-if planning:** preview an additional allocation before assigning someone on the allocation board. Scenarios
  do not save assignments.

Search and filter by unit, project, resource condition, and project status; export the filtered figures to CSV.
Day figures are planning equivalents, not recorded timesheets: a 50% allocation over ten working days with two full
leave days produces five planned contribution days and four effective days (80% retained). Holidays, configured
working days, and half-day leave are included. Current allocation figures refer to today; contribution figures follow
the selected reporting period. Access follows existing resource, project, and leave permissions; restricted leave
information appears as unavailable. Milestone and risk edits require project-edit permission and create audit records.
Resource allocation is automatic: one project gets 100%, two concurrent projects get 50% each, and three or more
share 100% equally. Leadership and resource roles count toward the same project membership, so a person is counted
once per project. Shares follow assignment start and release dates and update when assignments change. Percentages
are displayed to two decimal places, with rounding distributed so the total remains 100%; manual percentages are
not required. Leave remains visible during the assignment and reduces effective contribution, without removing
the person from the project. Timeline and utilization contribution calculations use the share for each day.

A blank assignment release date follows the project's end date, including any later changes to that end date.
Explicit release dates take priority and cannot be later than the project end date. Release is shown on the
project end date; the following day is shown separately as the first available day. A shared resource's overall availability uses the latest ending assignment,
including scheduled future assignments; they remain allocated through the project end date and become available
the following day. If a commitment has neither a release date nor a project end date, overall availability is unknown.

Project administration shows resources first, with a **Leadership** table directly below, including each person’s project role.
Department pages show open projects linked directly or through their people and leadership, plus a searchable
people list with project links and **Allocated**, **Shared**, and **Free** status filters. Counts use current
assignments, including leadership; future-only bookings remain **Free now · booked ahead**.
Use **Show all** to view every department member. Only Super Admin can use **Change head**
on the Head of department card, search for an active person, and choose **Save head**.
Use **Edit project roles** to change managers or team leads. Project capacity shows full-time equivalents
and an explicitly labelled average share per person; it is not a staffing-completion percentage.

On a resource profile, the **Projects** tab lists current and upcoming assignments, including leadership.
Each row has **Remove**, **Change release date**, and **Move** controls for authorized administrators;
**Change start date** is also available for future bookings, with project and release-date validation;
bookings linked to a move must be rescheduled through that move. The separate “Manage projects” card is no longer shown. **Add to a project** remains inside the Projects tab.
Leadership removal also clears the named role, preserving assignment and manager history; replace any vacant
leadership roles from the project. A leadership move joins the destination team as a resource and does not
overwrite its leaders. Scheduled leadership departures survive project edits and clear the role when processed.

On the administration user page → **Projects**, choose **Remove now** beside the assignment to free capacity immediately with one click; **Schedule removal for later**
ends the assignment on the selected date. Future assignments have **Cancel booking**. These actions preserve the
employee account and assignment history. Cancel any pending move first. Project names and capacity chips on the
resource profile link to the project; project member cards expose **Manage / remove** for the same controls.

The additive migration `20261207150000_pmo_delivery_tracking` creates milestone and risk tables. Local-only examples
can be added after the existing resource/project sample scripts with `npx tsx scripts/demo/seed-local-pmo-tracking.ts`.
This script only accepts the local `xone_local` database and does not replace existing tracking records.

## Organisation hierarchy

Open **Administration → Organisation hierarchy** (`/admin/hierarchy`). Departments are the organisation's resource
structure: every business resource belongs to one department. Super Admin can create departments, employee roles and
employees, assign department heads, and edit each employee's role, department, title and reporting manager.
The **Reporting chart** supports search, department filters and expanding/collapsing teams. **Departments** shows
heads, employee roles and resources. Reporting levels have no fixed depth limit, including managers across departments.
Self-reporting and circular changes are blocked, including chains through inactive employees. Reporting changes
are audited transactionally and update the existing approval routing and reporting scopes.

Department creation does not require a unit. Units are removed from navigation, filters, forms and chart grouping;
legacy unit records remain in the database for historical compatibility. Employee creation, profile edits and CSV
imports require an active department. Existing resources keep their current department memberships. Development
departments require project assignments; PMO and shared departments can work without a project. Super Admin system
accounts sit outside the business reporting chart. Resource downloads group employees by their home department
and retain all of their project contributions. User and department administrators can view the hierarchy workspace;
its reporting editor is reserved for Super Admin.

Project Delivery's ordered employee roles are **Chief Delivery Officer → Head of Delivery → Development Manager →
Senior Software Engineer → Junior Software Engineer**. The order is stored in `Role.hierarchyOrder` and can be
edited in **Administration → Employee Roles** (1 is highest). The organisation hierarchy shows the ordered roles and
whether employees have been assigned. Role position does not change security capabilities or named reporting lines.
Existing Team Lead/Developer records remain available so employee promotions and reporting changes can be assigned
explicitly. After migrations, configure the local roles with `npx tsx scripts/configure-delivery-hierarchy.ts`;
this idempotent script only accepts `xone_local`, audits changes, and preserves employee/project assignments.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build for production, serve the build |
| `npm test` | Unit tests (Prisma is mocked; see `src/test/prismaMock.ts`) |
| `npm run test:db` | Real-database scenarios; needs `XONE_DB_TEST_URL` pointing at a disposable `xone_f2_*` database |
| `npm run lint` / `npx tsc --noEmit` | ESLint (includes the module-boundary and "today" rules) and the type check |
| `npm run knip` | Unused files and exports |
| `npx prisma migrate dev --name <change>` | Create a migration after editing `prisma/schema.prisma` (TiDB needs one clause per statement) |

A pre-commit hook (husky + lint-staged) runs ESLint on staged files and the type check. CI (`.github/workflows/ci.yml`)
runs the type checks, lint, both test suites and the build on every push; `bitbucket-pipelines.yml` runs the same
checks on the Bitbucket mirror.

## Where things are

- `src/app` — routes, pages and server actions (`actions.ts` next to the page they serve).
- `src/lib` — domain services. Modules with a public contract: `resource/public.ts`, `performance/public.ts`,
  `skill/public.ts`, `project/public.ts`, `leave/public.ts`. The rules are in `docs/architecture/XONE_MODULE_BOUNDARIES.md`.
- `src/lib/forms.ts`, `src/lib/actionResult.ts`, `src/lib/errors.ts`, `src/lib/env.ts`, `src/lib/dates.ts`, `src/lib/log.ts` —
  the shared primitives for validation, action results, domain errors, configuration, day arithmetic and logging.
- `src/components` — React components; `src/components/ui` are the primitives.
- `prisma/` — schema, migrations and seeds. `scripts/` — operations, imports and demo tooling (see `scripts/README.md`).
- `docs/` — architecture, migration verification, release runbooks (`docs/runbooks/`).

## Deploying

Two production targets exist and are documented in `DEPLOYMENTS.md`: Vercel (TiDB) and the office server
(`deploy/SERVER-GUIDE.md`, deployed with `deploy/redeploy.sh`). Nothing is deployed without the owner's say-so, and every
deployment is recorded there with its commit.

## The IT Service Desk

A separate app (`xone-servicedesk`) on the same host shares the XD Resource Portal's login cookie and reads identity through the
`sd_identity_v1_*` database views. The deployment notes in `deploy/SERVER-GUIDE.md` cover its nginx routing, database grant
and shared secret.
