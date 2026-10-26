# XOne — Department HOD & Project Reporting Hierarchy Enhancement

Date: 2026-09-28. Branch: `feature/org-reporting-hierarchy` (from `main` at the verified V1 RC, commit `022ea45`), HEAD `c3126b6`, 4 commits, not merged, not pushed. **Production was not touched**: no deploy, no production migration, no real organization data loaded, the V1 RC was not retagged. No other module was started.

## Overall Result

The core of the spec is built and verified: an additive schema (`Department.hodId`/`active`/`kind`, `ProjectDepartment`, `Project.hopUserId`), a central, pure, fully-tested fallback-chain resolver (`src/lib/reporting/authorityCore.ts` + its Prisma wrapper `authority.ts`) that keeps ORGANIZATIONAL/FUNCTIONAL/PROJECT reporting separate and fails closed rather than guessing, admin UI to assign Department HODs and manage Project↔Department membership with full audit trail, two read-only AI tools, and DB-level verification on a disposable database including the full local migration chain. A real regression was found and fixed during verification (below) — the process worked as intended.

Not built to the same depth: the dedicated read-only "reporting chain" UI component (section 34's exact display format), Resource-view surfacing of Department/HOD/authority (section 29), and PMO's `PROJECT_COORDINATOR_CHANGED` audit event (there is no stored "PC" identity to change — see Design Decisions). These are scoped out explicitly below, not silently dropped. Given that, and per the instruction to be explicit rather than overclaim, the verdict is **VERIFIED WITH CONDITIONS**.

## Existing Architecture Review (section 25)

Every existing `isTopOfHierarchy` (the pre-existing single-global-authority concept) call site was found and classified. None were changed.

| File | Use | Classification |
|---|---|---|
| `src/lib/hierarchy.ts` | Org-chart/`reportsTo` tree walk | GLOBAL_ORG_AUTHORITY — this *is* ORGANIZATIONAL reporting, correctly untouched |
| `src/app/admin/users/actions.ts` | A top-of-hierarchy user's `reportsToId` is forced null | GLOBAL_ORG_AUTHORITY |
| `src/components/Nav.tsx` | Gates the "Team Dashboard" nav item | GLOBAL_ORG_AUTHORITY |
| `src/app/me/page.tsx`, `src/app/admin/users/new/page.tsx`, `src/app/admin/roles/{page,actions}.ts` | Display/role-form only | UNRELATED |
| `src/app/analytics/page.tsx` | Finds "management" users for an analytics scope | GLOBAL_ORG_AUTHORITY |
| `src/app/concerns/{page,actions}.ts` | Escalates/authorizes concerns to the top authority | GLOBAL_ORG_AUTHORITY |
| `src/lib/leave/leaveService.ts`, `src/lib/leave/visibility.ts` | F3's approver fallback when no direct manager exists | LEGACY_FALLBACK — see Leave Impact |
| `src/lib/performance/scoringOwnership.ts` | F2's bench/shared-resource scoring fallback | LEGACY_FALLBACK — see Performance Impact |
| `src/lib/reconcile/v1Reconcile.ts` | Hard release blocker: exactly one active top-of-hierarchy user | GLOBAL_ORG_AUTHORITY, release-gate specific |
| `src/lib/reminders.ts` | Routes reminders through the same fallback | LEGACY_FALLBACK |

No `DEPARTMENT_HOD` or `PROJECT_AUTHORITY` usages existed before this phase — that concept is new. Nothing here was "blindly replaced"; the new resolver was built alongside, and F2/F3/F4/the release-blocker logic all still read `isTopOfHierarchy` exactly as before.

## Design Decisions (read before the sections below)

- **Hierarchy selection is by the person's home Department's `kind`** (`DEVELOPMENT | PMO | SHARED_FUNCTION`, nullable, admin-set, never inferred from a name string), not by any new "project role" field. `ProjectResourceAssignment.projectRole` stays free text, untouched.
- **No stored "Project Coordinator" identity.** A PMO-kind person on a project who is not the project's `projectManagerUserId`/`hopUserId` *is* the PC, structurally. This satisfies "avoid storing both PMO HOD and PMO Head as separate people unless business data proves otherwise" but means there is no single field whose change would fire `PROJECT_COORDINATOR_CHANGED` — that audit event is not wired to anything (documented as a gap below, not fabricated).
- **PMO Head = the PMO Department's HOD**, per the spec's explicit default. No separate "PMO Head" identity was created.

## Department HOD Model

`Department` gained `hodId Int?` (FK to `User`, `onDelete: SetNull`), `active Boolean @default(true)`, `kind DepartmentKind?`. **`hodId` is deliberately not unique** — one User may head multiple Departments (verified: `src/lib/reporting/authority.db.test.ts`'s "one user can head two departments" case, and in the browser via a synthetic test department). A Department can have at most one HOD at a time (scalar FK, trivially enforced). Admin UI: `/admin/departments` — assign/change HOD, set kind, toggle active, shows active-staff and active-project counts. Change is audited as `DEPARTMENT_HOD_ASSIGNED` (first assignment) or `DEPARTMENT_HOD_CHANGED` (thereafter), in one transaction, with before/after JSON. HOD candidate must be an active, non-suspended user (validated before the transaction). Verified live in the browser against the real local dataset: created a synthetic department, assigned Super Admin as HOD, confirmed the audit rows, then deleted it — the real 100+-person dataset was not altered.

## Project ↔ Department Model

New `ProjectDepartment { projectId, departmentId, active }`, `@@unique([projectId, departmentId])`, department FK is `onDelete: Restrict` (a Department can't be deleted out from under a project reference), project FK is `onDelete: Cascade`. `src/lib/reporting/projectDepartments.ts`: `addProjectDepartment`/`removeProjectDepartment`/`listProjectDepartments`. **Removing a Department from a Project never changes that Department's HOD** — verified by code inspection (the removal path only touches the `ProjectDepartment` row) and by there being no code path from it to `Department.update`. Removal is blocked with an actionable message when the project still has someone in that department's project-level position (Development Manager for DEVELOPMENT; PM/HOP for PMO) or an open assignment for someone whose home department is the one being removed. Admin UI: a "Departments on this project" card on `/admin/projects/[id]`, add via select, remove per row; audited as `PROJECT_DEPARTMENT_ADDED`/`PROJECT_DEPARTMENT_REMOVED`.

## Development Hierarchy

SE → Team Lead → Development Manager → Department HOD, each rung skipped if the occupant is missing or inactive/suspended, first active occupant wins. The Team Lead used is the person's own *responsible* Team Lead for that specific assignment — reusing the exact precedence `getOwnedResourceIds` (F1) already established: the assignment's `teamLeadUserId` snapshot if set, else the assignment's `ProjectTeam.teamLeadUserId` if that team is active. This was a deliberate reuse, not a reinvention, so the new resolver never disagrees with F1 about who a person's Team Lead is. Verified in `authorityCore.test.ts` (pure, 8 cases) and `authority.db.test.ts` (real Prisma, 5 cases incl. an inactive-Team-Lead skip).

## PMO Hierarchy

PC → Project Manager → HOP (Head of Program) → PMO Department HOD, mirroring Development exactly (same fallback mechanics, different fields: `Project.projectManagerUserId`/`hopUserId`). `Project.hopUserId` is new (additive migration, indexed, `onDelete` default `Restrict` via Prisma's implicit relation action — no cascade risk to Project). Admin UI: a "PMO Leadership" card on the project page (Project Manager / Head of Program selects), changes audited as `PROJECT_MANAGER_CHANGED`/`PMO_HOP_CHANGED`. Verified in `authorityCore.test.ts` (7 cases) and `authority.db.test.ts` (4 cases incl. PC falling back to HOP when PM is unset).

## Shared Functions

A person in a `SHARED_FUNCTION` (or unclassified/`null`) Department resolves straight to their own Department's HOD, **regardless of project** — project participation never substitutes for functional reporting (the explicit BA/Artea example from the spec). If that Department has no HOD, the outcome is `NO_FUNCTIONAL_AUTHORITY` — it never falls across into another department's HOD (verified: a department with no HOD does not silently resolve to, e.g., the Development HOD). Verified in both the pure and DB-backed test suites.

## Reporting Authority Resolver

`src/lib/reporting/authorityCore.ts` (pure) + `src/lib/reporting/authority.ts` (`server-only`, Prisma):
- `resolveReportingAuthority({ userId, projectId?, effectiveDate?, purpose? })` → `{ authorityUserId, authorityType, authorityLevel, fallbackDepth, departmentId? }` or `{ error: "NO_REPORTING_AUTHORITY" | "NO_FUNCTIONAL_AUTHORITY" }`.
- `resolveProjectReportingContext(userId, projectId, effectiveDate?)` → `{ userId, projectId, department, hierarchy, immediateAuthority, fallbackUsed, fallbackDepth, readinessState }`, matching the spec's example shapes exactly (including the TL-missing → DM example with `fallbackUsed: true, fallbackDepth: 1`).
- No Prisma type leaks through the public surface (`AuthorityCandidate` etc. are plain interfaces). Deterministic: same inputs (including `effectiveDate`) always produce the same outcome; effective-dating reuses `isAssignmentEffective` from `resourceAllocationMath.ts` rather than reimplementing date logic.

## Fallback Rules

Centralized in one function, `resolveAuthorityChain` — callers build an ordered candidate list, this function alone decides "first active wins" and which error applies. It is not reproduced anywhere else; every page/action that needs reporting authority (currently: the two AI tools) calls through `authority.ts`. Fails closed by construction: the loop only returns a *present, active* occupant — there is no code path that falls back to "an admin" or "first available person."

## Project Visibility

Being a Department HOD does not, by itself, expand `getResourceScope`/`getPerformanceScope`/`hasOrganizationView` (unchanged this phase — verified by the full existing authorization test suite staying green). `ProjectDepartment` membership is a real, queried association (used by readiness's Development-HOD-fallback lookup and available to future scope work) but was **not** wired into the visibility-scope functions in this phase — doing so is a distinct, larger change (extending `getResourceScope` to consult Department HOD membership) that the spec's "smallest explicit association" and "don't overload" guidance argues for scoping separately rather than bolting on here. Documented as a Remaining Condition, not silently done partially.

## Readiness (sections 35-36)

**A real design correction happened here, documented in full because it matters.** The first implementation added `READY_WITH_GAPS` directly to F4's existing `src/lib/project/readinessCore.ts` (`evaluateOperationalReadiness`), treating "project has a Development Manager" as a fallback that covers a missing responsible Team Lead. Running the **required disposable-database verification** (`npm run test:db` against `xone_org_hierarchy_verify`) caught it immediately: `f4Journeys.db.test.ts`'s reconciliation test failed because a real BLOCKER ("N assignments need a responsible Team Lead") disappeared from `v1Reconcile`'s findings. The reason: F2 scoring ownership has **no** DM fallback for a missing per-assignment Team Lead — F4's readiness page exists specifically to force an explicit admin backfill (`backfillAssignmentTeamLeadsAs`), never to infer one. Softening that BLOCKED state would have silently hidden a real release blocker — exactly the kind of silent F2 change the spec's non-interference constraint forbids.

**Fix**: `readinessCore.ts`/`readiness.ts`/the project-readiness admin page/`home` page were reverted to their exact pre-phase state (confirmed via a side-by-side worktree diff against `main`). `READY_WITH_GAPS` was reimplemented instead as `authorityCore.ts::reportingReadinessFromOutcome(outcome)` — derived directly from the already-tested resolver (`READY`: no fallback needed; `READY_WITH_GAPS`: a higher rung stood in but an authority was found; `BLOCKED`: chain exhausted) — and exposed only via `resolveProjectReportingContext`'s new `readinessState` field. It has no code path into F4's scoring-readiness gate. Verified: 3 pure tests, plus the full `f4Journeys.db.test.ts` suite passing again (80/80 real-DB tests).

## Admin Experience

`/admin/departments`: HOD/kind/active editing, staff + active-project counts, per earlier section. `/admin/projects/[id]`: PMO Leadership card (PM/HOP) and Departments-on-this-project card (add/remove with safe-removal blocking), alongside the pre-existing Development Manager/Team Lead leadership section — visually consistent with it, not a parallel redesign. Both gated by the existing `canManageDepartments`/`canEditProjects` capabilities (no new capability introduced).

## Resource Experience

**Not built.** Section 29 (surface Department/HOD/Project authority/Functional authority on resource views without overloading the Allocation Board) was not implemented — `resolveProjectReportingContext` is ready to be consumed by a resource-detail-page card, but no such card was added. Listed as a Remaining Condition.

## AI

Two new read-only tools in `src/lib/ai/toolRegistry.ts`, following the existing pattern exactly (capability-gated, `selfAuthorizing` where appropriate, internal errors never surfaced): `getMyReportingAuthority` (self, optional `projectId`) and `getReportingAuthorityFor` (target user, enforced through the registry's existing generic `userId` resource-scope check — not reimplemented, so it can't expand visibility). Both call `resolveReportingAuthority` only and return `{ authority, level, type, viaFallback }` — no raw Department/Project table access. Tool count assertions updated 26 → 28 with an explanatory comment (an intentional, in-scope addition, not a dropped-coverage regression). Live end-to-end chat was **not** verified — this environment has no live AI provider key, the same limitation F4's report already recorded as a release blocker; the tool wiring itself is covered by the registry's own passing test suite.

## Migration

`prisma/migrations/20261004090000_org_reporting_hierarchy/`: hand-written, single-clause statements throughout (this codebase's established TiDB-compatibility convention). Purely additive: new nullable columns, one new table, two new indexes/FKs. **No HOD was auto-assigned to anything** — `hodId` starts `null` everywhere, `kind` starts `null` everywhere; nothing infers a Department's kind or HOD from role name, job title, email, or the existing single Head-of-Delivery/top-of-hierarchy user. A "readiness report for Departments missing HOD" as its own screen was not built as a separate feature, but the same information is already visible per-department on `/admin/departments` (HOD column, "not set").

## Historical Integrity

No existing table's data was rewritten. `ProjectDevelopmentManagerPeriod` (F1's DM-history snapshots) and `WeeklyScore` (F2's approved-score records) were asserted, in a real-DB test, to be byte-for-byte unchanged in row count across resolver calls (`authority.db.test.ts`, "does not mutate F1/F2 historical data"). The `updateProject` changes add PM/HOP change-tracking (new audit events) but don't touch F1's DM-period history mechanism, which already existed and was left as-is.

## Performance (F2) Impact

**Not changed.** `scoringOwnershipCore.ts`/`scoringOwnership.ts` were not edited. Documenting the future path per the spec's instruction:
1. The resolver is available now (`resolveReportingAuthority`).
2. F2's bench-fallback branch (`decideScoringOwnership`'s "0 effective projects → `reportsTo` fallback manager") is the one place F2 still leans on the old single-global-HOD assumption via `isTopOfHierarchy`, and is the natural candidate to consult the new resolver's FUNCTIONAL (Department HOD) result instead, in a future phase.
3. Required future change (not made here): decide whether a bench resource's scorer should become their home Department's HOD rather than their org-chart manager, and whether that changes who scores today's already-approved reviews (it must not — historical snapshots stay as recorded).
4. No new scoring policy was introduced.

## Leave (F3) Impact

**Not changed.** `leaveService.ts`/`visibility.ts`/`approverCore.ts` were not edited. `decideLeaveApprover`'s existing fallback (exactly one active `isTopOfHierarchy` candidate, else `NO_APPROVER`/`AMBIGUOUS_APPROVER`) is unaffected — verified by the full F3 test suite passing unchanged. The same future-path note as Performance applies: Department HOD is a plausible richer fallback than the single global top-of-hierarchy user, but that's a leave-approval policy decision for a future phase, not made here.

## Unit Tests

658 passing (72 files), up from 655 at the start of this phase. New: `authorityCore.test.ts` (23 cases: Development/PMO/Shared-function fallback matrices, `chainToHierarchy`, `reportingReadinessFromOutcome`). No existing test was weakened to pass — two AI-tool-count assertions were updated (26 → 28) with an inline comment explaining the two intentional additions.

## Real-DB Tests

80 passing (8 files) against disposable `xone_org_hierarchy_verify` (dbTestSetup.ts's DB-name allowlist was widened to include this name alongside the existing `xone_f2_*/f3_*/f4_*` convention). New: `authority.db.test.ts` (14 cases) exercising the resolver against real Prisma relations (Development/PMO/Shared-function chains, cross-department HOD reuse, inactive-Team-Lead skip, `resolveProjectReportingContext`'s hierarchy/fallback fields, F1/F2 historical-row-count non-mutation). All pre-existing F1-F4 DB tests pass, including after the readiness regression above was found and fixed.

## Browser Validation

Performed against the real local dataset (107 real people, 8 real projects, logged in as the existing local Super Admin session) after discovering and fixing a stale-generated-Prisma-client issue (`npx prisma generate` had not been rerun since the schema change; `/admin/departments` 500'd with "Unknown field `hod`" until it was). After the fix:
- `/admin/departments` renders correctly with the real dataset; created a synthetic "ZZ Test Verification Dept", set Kind=Shared Function and HOD=Super Admin, confirmed the `DEPARTMENT_CREATED`/`DEPARTMENT_HOD_ASSIGNED`/`DEPARTMENT_UPDATED` audit rows with correct before/after JSON, then deleted it — the real data was not altered.
- `/admin/projects/17` (Artea, a real project) renders the new "PMO Leadership" and "Departments on this project" cards alongside the existing Leadership section, no console errors.
- `/admin/project-readiness` still shows plain READY/BLOCKED against real data (confirms the readiness revert is intact) — this dataset genuinely has 44 real assignments with no responsible Team Lead across several projects, which is exactly the kind of finding the fixed-vs-buggy readiness behavior needed to keep surfacing correctly.
- Multi-persona positive/negative visibility testing (the 9 listed personas) was **not** performed beyond Super Admin — a real time/scope tradeoff given everything above; the underlying capability gates (`canManageDepartments`, `canEditProjects`) are pre-existing and unchanged, so the risk is limited to the new UI sections rendering behind them, not new access being granted.

## Regression

Full `npm test` (658/658) and `npm run test:db` (80/80) pass, including every pre-existing F1-F4 suite (`f4Journeys.db.test.ts`, `f2ScoringOwnership.db.test.ts`, `f3Leave.db.test.ts`, `finalRegression.test.ts`, etc.) unchanged in behavior except the two documented, intentional AI-tool-count updates.

## Quality Gates

| Gate | Result |
|---|---|
| `npx tsc --noEmit --incremental false` | clean |
| `npx tsc -p tsconfig.test.json --noEmit` | clean |
| `npx prisma validate` | valid |
| `npm run lint` | clean |
| `npm test` | 658/658 |
| `npm run test:db` | 80/80 (disposable `xone_org_hierarchy_verify`) |
| `npm run build` (Turbopack) | succeeds, all routes compile |
| `npm run build -- --webpack` | succeeds, all routes compile |

## Files Changed

16 files, +1042/-35 vs `main` (4 commits): schema + migration; `src/lib/reporting/{authorityCore,authority,projectDepartments}.ts` + 2 test files; `src/app/admin/departments/{page,actions}.tsx`; `src/app/admin/projects/{actions.ts,[projectId]/page.tsx}`; `src/lib/resourceProjects.ts` (PM/HOP change tracking); `src/lib/ai/toolRegistry.ts` + 2 test-count updates; `src/lib/dbTestSetup.ts` (DB-name allowlist). No file outside this list was touched — in particular, `readinessCore.ts`, `readiness.ts`, `home/page.tsx`, `employeeHome.ts`, `project-readiness/page.tsx`, and every F2/F3 file are byte-identical to `main`.

## Remaining Conditions

1. **Resource-view surfacing (section 29) not built** — `resolveProjectReportingContext` is ready to be consumed, but no card was added to `/resources/[userId]` or the Allocation Board.
2. **Dedicated reporting-chain read-only UI component (section 34) not built** — the data contract (`hierarchy`, `fallbackUsed`, `readinessState`) exists; no page renders it yet.
3. **`PROJECT_COORDINATOR_CHANGED` audit event is unused** — by design there is no stored PC identity to change (see Design Decisions); if a future phase adds one, wire the event then rather than firing it against nothing now.
4. **`ProjectDepartment` membership does not yet narrow visibility scope** — `getResourceScope`/`getPerformanceScope`/`hasOrganizationView` are unchanged this phase; being a Department HOD does not currently expand or restrict what that person sees beyond pre-existing behavior.
5. **Live AI chat unverified** — no live provider key in this environment (same condition F4 already recorded).
6. **Browser validation covered Super Admin only**, not all 9 listed personas, for time reasons.
7. **F2/F3 future-consumption of the resolver is documented, not implemented** — per spec, correctly deferred, but still open work for a future phase.
8. **A real Prisma-client staleness trap exists in this dev environment**: after any `prisma/schema.prisma` change, `npx prisma generate` must be rerun and the dev server restarted, or admin pages 500 with a cryptic "Unknown field" error. Not new to this phase, but worth a standing note since it cost real debugging time here.

## Recommendation

Merge to a working branch once conditions 1, 2 and 4 are prioritized (they're the parts of the spec a real admin/resource user would notice missing); conditions 3, 5, 6, 7 are acceptable to close in a follow-up phase. Do not deploy or migrate production without explicit authorization, and do not treat this branch as replacing or retagging the V1 RC (`022ea45`) — it is a separate, unreleased enhancement on top of it.

XONE ORGANIZATION & REPORTING HIERARCHY VERIFIED WITH CONDITIONS
