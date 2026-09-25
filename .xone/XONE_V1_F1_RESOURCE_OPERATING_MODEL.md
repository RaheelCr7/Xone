# XOne V1 F1 — Project & Resource Operating Model

## Status

F1 is implemented, unit-tested (453 tests, 87 new), verified in a real browser against a disposable database, and reconciled with SQL and a read-only verification script (52/52 checks). Production and the local demo database were **not** touched. F2 (scorer ownership), F3 (leave) and everything listed in section 37 of the brief were **not** started.

Verdict is at the end of this document.

## Architecture Decisions

Recorded before implementation, after inspecting `Project`, `ProjectTeam`, `ProjectResourceAssignment`, requests/candidates, releases, Resource 360 / Team Lead 360 / Management 360, capabilities and audit.

| # | Decision | Why |
|---|---|---|
| D1 | **Development Manager gets a dedicated field**, `Project.developmentManagerUserId`. The existing `projectManagerUserId` and `deliveryManagerUserId` stay untouched. | In this organisation *Project Manager*, *Head of Delivery* and *Development Manager* are different Staff Roles. Reusing `deliveryManagerUserId` would silently redefine existing data. |
| D2 | **Team Leads reuse `ProjectTeam`.** One active team with a lead = one Team Lead slot; the 1–5 rule is enforced in `resourceTeams.ts`. No parallel Team Lead table. | `ProjectTeam` already carries `teamLeadUserId`, requests and assignments already point at it. |
| D3 | **Assignment ownership is a snapshot**: `ProjectResourceAssignment.teamLeadUserId` (FK to User, not a name) written when the assignment is created. | Team Lead history must not change when project leadership changes later (brief §25–27). |
| D4 | **A Team Lead change or a move is a new successor assignment**, linked by `predecessorAssignmentId`. The old row only gets its end date/status changed. | "Temporal/revision approach preferred over destructive replacement" (brief §12, §26). Reuses the existing release and interval model. |
| D5 | **Development Manager history** lives in `ProjectDevelopmentManagerPeriod` (effective-dated). | The Development Manager of a long-running assignment changes while the assignment does not, so a snapshot on the assignment is not enough. |
| D6 | **No new capabilities.** Existing ones express the policy: `canManageProjectTeams` (Team Leads), `canEditProjects` (Development Manager), `canAssignResources` + `canScheduleRelease` (move), `canEditAssignment` (Team Lead change / allocation), `canViewAllResources` / `canViewProjects` (organisation-wide read). | Brief §29: add a granular capability only if the current model cannot express the policy. |
| D7 | **Visibility is relationship-based** (assigned / leads a team / is the project's Development Manager) plus the existing read capabilities; mutation authority stays capability-based. | Employee, Team Lead and Development Manager have no admin capability by design, yet must see their project. |
| D8 | **Date convention is unchanged**: `plannedReleaseDate` is the *first instant the allocation is no longer effective*. A move/hand-over sets the old `plannedReleaseDate` = the new `startDate` = the effective date. | Brief §14: reuse existing interval semantics. Verified: no overlap and no gap at the boundary. |
| D9 | **Bench and Shared are derived** everywhere. No `isShared`/`isBench` column exists. | Brief §2, §15, §17. |

## Project Leadership Model

- Exactly one Development Manager (`Project.developmentManagerUserId`, a User relation, active user required).
- 1–5 Team Leads (active teams with a lead, distinct users).
- A project is **operationally ACTIVE** only with both. New projects created without full leadership are created **PLANNED** (setup) and can be activated once ready. Clearing the Development Manager of an ACTIVE project is rejected; you replace it.
- Legacy ACTIVE projects (for example the migrated shells) are grandfathered and show a "Leadership incomplete" banner. The Admin assignment path refuses to assign into a project until leadership is complete.
- Rules live in the pure module `projectLeadershipRules.ts` and are enforced by `resourceTeams.ts` / `resourceProjects.ts` inside Serializable transactions with a per-project row lock, so direct service calls cannot bypass them.

## Development Manager

Set at creation or from the project page (`canEditProjects`). Every change closes the open `ProjectDevelopmentManagerPeriod`, opens a new one, updates the project, and audits before/after. Re-saving the same person does not churn history.

## Team Leads

Add / remove from the project page (`canManageProjectTeams`). Maximum 5 (also enforced when someone bypasses the UI; verified in the browser). A dormant team of the same person is re-activated instead of creating a second slot. A Team Lead who still owns open assignments cannot be removed or replaced; hand the resources over first. Removing the last Team Lead of an ACTIVE project is rejected.

## Resource Ownership

Every assignment created through the Admin path carries `teamLeadUserId` + `projectTeamId`. The lead must currently lead an active team **on the same project** (so an Artea resource cannot get a CFG lead), and must be an active, non-suspended user. Import, bulk transfer and candidate allocation keep working and also snapshot the lead whenever a team is given. Legacy assignments with no team keep `NULL` and display "—".

## Assignment Model

Existing lifecycle kept: `PLANNED → ACTIVE → RELEASE_SCHEDULED → RELEASED`, `CANCELLED`. New columns: `teamLeadUserId`, `predecessorAssignmentId`. Editing an owned assignment can no longer overwrite its team (the edit form lost its Team select); the only ways to change ownership are the dated revisions below. A legacy assignment with no team may be given one once.

## Planned Release

The Assign form has "Planned release (optional)"; the table column is "Assigned until". Existing schedule / change / cancel release actions are unchanged, except that a release which exists *because of a move or Team Lead change* can no longer be edited on its own (it must be undone as a transfer).

## Future Assignment

Any start date after today creates a `PLANNED` assignment; it never counts toward allocation before its start. Future assignments use a distinct audit action (`RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED`) and notification. `activateDueAssignments()` (cron `process-releases`) flips due `PLANNED` rows to `ACTIVE` so the label matches the derived state.

## Resource Transfer

`moveResource` (`resourceTransfers.ts`):

1. validates the source (active or release-scheduled, not already ending earlier, no other pending revision), target project leadership, target Team Lead **of the target project**, role, allocation, dates;
2. runs the existing interval capacity check with the outgoing assignment ending on the effective date (over-allocation goes through the existing signed confirmation, extended with kind `MOVE`);
3. in one Serializable transaction re-checks concurrency and capacity, sets the old assignment to `RELEASE_SCHEDULED` with `plannedReleaseDate = effectiveDate`, and creates the successor (`PLANNED` until then) with `predecessorAssignmentId`;
4. audits before/after and notifies the resource and the new Team Lead.

`cancelScheduledTransfer` undoes a not-yet-started move or Team Lead change (successor becomes `CANCELLED` and is retained; the old assignment resumes).

## Shared Resources

Derived: two or more effective assignments on the date. Shown as a "Shared" badge on the Admin project page, project views and the Allocation Board, and as `isShared` in the Resource contexts. Over-allocation behaviour is unchanged (60 + 40 = 100 is valid; above 100 needs the signed confirmation).

## Bench

Unchanged: active user with no effective assignment. Still derived; no Bench project.

## Team Lead Changes

`changeAssignmentTeamLead`: same-project revision at a future (or today's) effective date. The successor inherits the allocation, role and planned release; the old row keeps its Team Lead. Unit tests and the browser run confirm October history keeps the old lead.

## Historical Integrity

- Assignment rows keep their Team Lead snapshot forever; leadership changes never rewrite them.
- Development Manager at any date comes from the effective-dated periods. Browser check: after changing Artea's Development Manager, a July–August assignment still shows the old Development Manager and old Team Lead, while current rows show the new Development Manager.
- Cancelled successors stay in the table.
- Limit: history begins at the first recorded Development Manager period; earlier dates resolve to "none" rather than guessing.

## Employee Visibility

New **My projects** (`/resources/my-projects`, in the sidebar for everyone) and a read-only project page. An Employee sees, per assignment: project, Development Manager, Team Lead, own allocation, start, planned release, status. No other resource, no other Team Lead, no Bench, no admin controls, and unassigned projects return "Not found or access denied."

## Team Lead Visibility

Project page shows the Development Manager, all Team Leads and only the resources owned by that Team Lead (snapshot first, project team as legacy fallback) plus the viewer's own row. No global Resource Management is granted; existing Team Lead 360 and request functions are unchanged.

## Development Manager Visibility

The entire project: all Team Leads, all resources, ownership per lead, allocation, dates, planned releases, future and scheduled assignments, Shared badge. Read-only.

## Management Visibility

Organisation-wide read through the existing `canViewAllResources` / `canViewProjects`: projects list (now with Development Manager and Team Lead count), project pages, Allocation Board (Shared badge), Bench, Upcoming Releases (transfers are labelled "Team Lead change" / "Moving to …"). Mutation controls are not rendered without the mutation capabilities.

## Admin Resource Management

On `/admin/projects/[id]`: Leadership panel, Team Lead table, Assign (Team Lead required, planned release, future start), per-row Schedule / change / cancel release, Move resource, Change Team Lead, Cancel scheduled change, Edit assignment, Activate project. Resource detail (`/resources/[userId]`) now shows Current, Future and History with Development Manager and Team Lead.

## Authorization Changes

| Action | Requires |
|---|---|
| Set Development Manager, activate project | `canEditProjects` |
| Add / remove Team Lead | `canManageProjectTeams` |
| Assign / schedule future assignment | `canAssignResources` |
| Move resource | `canAssignResources` **and** `canScheduleRelease` |
| Change Team Lead, edit allocation | `canEditAssignment` |
| Cancel scheduled change, schedule / change release | `canScheduleRelease` (Team Lead of the team may still schedule their own releases, as before) |
| Read a project in full | `canViewAllResources` or `canViewProjects`, or being its Development Manager |

No role-name checks. `f1Authorization.test.ts` proves an Employee and a read-only Management user cannot mutate.

## Audit

All inside the mutation transaction via `writeOperationalAudit`, with actor, target user and JSON `before`/`after`: `RESOURCE_ASSIGNED`, `RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED`, `RESOURCE_MOVED`, `RESOURCE_TEAM_LEAD_CHANGED`, `RESOURCE_TRANSFER_CANCELLED`, `RESOURCE_ASSIGNMENT_UPDATED` (now with before/after fields), `RESOURCE_RELEASE_SCHEDULED/CHANGED/CANCELLED` (existing), `PROJECT_DEVELOPMENT_MANAGER_CHANGED`, `PROJECT_TEAM_LEAD_ADDED/REMOVED/CHANGED`. Labels added to the audit page.

## Notifications

Three new event keys (also toggleable in Settings): `RESOURCE_MOVED`, `RESOURCE_TEAM_LEAD_CHANGED`, `RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED`. The resource and the receiving Team Lead are notified with idempotency keys; failure isolation is the existing `notify()` behaviour. No redesign.

## Database Migration

`prisma/migrations/20260926090000_f1_resource_operating_model/migration.sql` — additive only: `Project.developmentManagerUserId`, `ProjectDevelopmentManagerPeriod`, `ProjectResourceAssignment.teamLeadUserId` and `.predecessorAssignmentId` (+ indexes/FKs) and an idempotent backfill of `teamLeadUserId` from each assignment's existing team.

Verified on a disposable **copy** of the local demo database (133 users, 9 projects, 74 assignments, 7,400 total allocation) with 3 legacy team assignments added: all counts identical afterwards, the 3 assignments were backfilled, `prisma migrate diff` reported no drift. `db push` was not used. Production was not touched.

## Tests

87 new tests (366 → 453), all executable (mocked Prisma transactions, pure rule modules) — no source-text assertions. A mutation check (raising the Team Lead cap, opening visibility, removing the "already ends earlier" guard) made the relevant tests fail, then was reverted.

| File | Covers |
|---|---|
| `f1ProjectLeadershipRules.test.ts` | 1 and 5 Team Leads accepted, 6th rejected, duplicates, last-lead removal, readiness |
| `f1LeadershipService.test.ts` | service-level 1..5 rule, inactive/suspended lead, dormant team reuse, open-assignment guard, Development Manager rules and history, PLANNED vs ACTIVE |
| `f1AssignmentTeamLead.test.ts` | valid project lead + snapshot, other project's lead rejected, inactive lead, future assignment + planned release, shared 60+40 vs 110, owned team cannot be overwritten |
| `f1RevisionMath.test.ts` | boundary (no overlap), same-day start, past/short/ended/planned rejections |
| `f1ResourceTransfers.test.ts` | move, future move, history preserved (old row's lead/project/allocation untouched), audit before/after, capacity + later-conflict confirmation, signed confirmation, concurrency, Team Lead change, cancel scheduled change, pending-revision guard |
| `f1EffectiveContext.test.ts` | F2 context: Bench, Shared, future, snapshot lead, Development Manager at date |
| `f1ProjectAccessRules.test.ts`, `f1ProjectAccess.test.ts` | Employee / Team Lead / Development Manager / Management / unrelated, no leaks, My projects |
| `f1Authorization.test.ts` | Employee and read-only Management cannot mutate; move needs both capabilities; cross-project smuggling rejected |

Two existing tests were adjusted for the new requirement (not weakened): `finalTwoBlockers.test.ts` (the Admin assignment form now names a Team Lead of a fully-led project), and one fixture in `crossModuleAvailability.test.ts` (two new required fields). The shared Prisma mock gained the new model.

## Browser Validation

Full record: `.xone/f1-browser-validation-results.json`. Real browser, disposable database, personas Admin, Employee, Team Lead, Development Manager, Management. All listed Admin workflows (leadership setup, assign, change Team Lead, planned release, future assignment, move, over-allocation confirmation, Development Manager change) and all persona checks passed; results reconciled with SQL and `scripts/f1-verify-db.ts` (`.xone/f1-db-verification-results.json`, 52/52).

## Regression Gates

| Gate | Result |
|---|---|
| `npx tsc --noEmit --incremental false` | PASS |
| `npx tsc -p tsconfig.test.json --noEmit` | PASS |
| `npx prisma validate` | PASS |
| `npm run lint` | PASS (0 warnings) |
| `npm test` | PASS — 453 tests (baseline 366) |
| `npm run build -- --webpack` | PASS |
| `npm run build` (Turbopack) | PASS |

Builds ran in copy-on-write clones of the repository so the developer server already running in the repo (port 3001) was not disturbed.

## Remaining Issues

1. **Local demo database is not migrated.** `kpi_scorecard` is still at 25 migrations (it is also missing `20260925160000_shared_rate_limit_buckets`). Until `npx prisma migrate deploy` is run against it, any local server pointed at it will error on assignment queries. I did not apply it because it was not requested; the command is in "Final Recommendation".
2. **Production is untouched.** It needs the additive migration (mind the TiDB non-transactional DDL note from earlier phases), then leadership must be filled in for existing projects: today's ACTIVE projects have no Development Manager or Team Lead, so Admin assignment into them is blocked until leadership is configured, and existing assignments show no Team Lead ("—") until owners are set.
3. Import, bulk transfer and candidate allocation do not *require* a Team Lead (backward compatibility); only the Admin path, move and hand-over do.
4. Team Lead 360 still derives a lead's team from `ProjectTeam`, not the snapshot; a resource scheduled to hand over stays in the old lead's 360 until the old assignment ends.
5. Project leadership changes are immediate (no future-dated Development Manager change). A Team Lead is replaced by handing resources over one by one (or by the per-resource dated change), then removing the old lead; there is no one-click bulk hand-over.
6. Development Manager history starts at the first recorded period; earlier dates resolve to none.
7. Date inputs are UTC calendar dates; the browser shows them in local time (a UTC-midnight date can display as the neighbouring local day).
8. The "Availability After" figure on Upcoming Releases now adds a continuing successor; the metric itself is unchanged.
9. A user who is both a Team Lead and given `canViewProjects` sees the whole project (capability design choice).

## F2 Readiness

Contract: `resolveEffectiveResourceContext(userId, effectiveDate)` (also exported through `@/lib/resource/public`, with an actor-scoped `getAuthorizedEffectiveResourceContext`). It returns total allocation, derived `isBench` / `isShared`, and for each effective assignment the project, role, allocation, dates, status, **responsible Team Lead** (the assignment's snapshot; `source` says whether it came from the assignment or a legacy project-team fallback) and the **Development Manager in office on that date**; future assignments are listed separately. Verified against the disposable database, including the hand-over instant, a Team Lead change, a move, and a historical assignment.

F2 still has to decide and build: the scorer algorithm, shared-resource rules, what to do with legacy assignments that have no Team Lead, and any Performance-side snapshotting. Nothing of that was started.

## Files Changed

New

- `prisma/migrations/20260926090000_f1_resource_operating_model/migration.sql`
- `src/lib/projectLeadershipRules.ts`, `resourceRevisionMath.ts`, `resourceTransfers.ts`, `projectAccessRules.ts`, `projectAccess.ts`
- `src/lib/resource/effectiveContextCore.ts`, `src/lib/resource/effectiveContext.ts`
- `src/app/resources/my-projects/page.tsx`, `src/app/resources/my-projects/[projectId]/page.tsx`
- Tests: `src/lib/f1ProjectLeadershipRules.test.ts`, `f1LeadershipService.test.ts`, `f1AssignmentTeamLead.test.ts`, `f1RevisionMath.test.ts`, `f1ResourceTransfers.test.ts`, `f1EffectiveContext.test.ts`, `f1ProjectAccessRules.test.ts`, `f1ProjectAccess.test.ts`, `f1Authorization.test.ts`
- `scripts/f1-seed-verification.ts`, `scripts/f1-verify-db.ts` (both refuse to run outside a `xone_f1_*` database)
- `.xone/XONE_V1_F1_RESOURCE_OPERATING_MODEL.md`, `.xone/f1-browser-validation-results.json`, `.xone/f1-db-verification-results.json`

Modified

- `prisma/schema.prisma`
- `src/lib/resourceTeams.ts`, `resourceProjects.ts`, `resourceAssignments.ts`, `resourceBulk.ts`, `resourceCandidates.ts`, `resourceReleases.ts`, `resourceBoard.ts`, `allocationConfirmation.ts`, `notificationEvents.ts`, `src/lib/resource/public.ts`
- `src/app/admin/projects/actions.ts`, `page.tsx`, `new/page.tsx`, `[projectId]/actions.ts`, `[projectId]/page.tsx`
- `src/app/resources/page.tsx`, `[userId]/page.tsx`, `upcoming-releases/page.tsx`
- `src/app/admin/audit-log/page.tsx`, `src/app/api/cron/process-releases/route.ts`, `src/components/Nav.tsx`
- Tests/mocks: `src/lib/finalTwoBlockers.test.ts`, `src/lib/insights/__tests__/crossModuleAvailability.test.ts`, `src/lib/ai/__tests__/setup.ts`

## Final Recommendation

1. Review the diff and commit F1.
2. Apply the migration to the local demo database when convenient:

   ```
   npx prisma migrate deploy
   ```

   (additive; it will also apply the earlier pending `shared_rate_limit_buckets` migration).
3. Before F2, decide how production's existing projects get a Development Manager, Team Leads and per-assignment Team Lead, then plan the production migration separately.
4. The disposable database `xone_f1_verify` is left for inspection; recreate it with `scripts/f1-seed-verification.ts` or drop it when done.

## Final Verdict

XONE V1 F1 VERIFIED — READY FOR SCORING OWNERSHIP
