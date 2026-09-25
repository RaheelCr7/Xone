# XOne V1 F2 — Dynamic Scoring Ownership

## Overall Result

F2 is implemented and verified at four levels: 53 new unit/behavioural tests (default suite 453 → 506), 10 real-MySQL scenarios, a disposable-database migration check, and a browser run of the Team Lead / Head of Delivery / Management flows including the transfer-then-shared acceptance scenario. All quality gates pass. F1 is unchanged in behaviour (its 52-check reconciliation still passes). F3 was not started.

One operational condition matters before this is switched on for real data: a person on **one** project can only be scored if their assignment names a responsible Team Lead, and the F1 migration left every existing assignment without one (74 of 74 in the local demo data). See *Remaining Conditions*.

Verdict is at the end.

## F1 Baseline

Recorded before any F2 code change: `tsc` PASS, test `tsc` PASS, `prisma validate` PASS, ESLint PASS, **453 tests PASS**, `npm run build` (Turbopack) PASS, `npm run build -- --webpack` PASS.

## Database Migration State

`DATABASE_URL` was checked rather than inferred: `localhost:3306/kpi_scorecard`, `mysqld` listening on `127.0.0.1`, data directory `/opt/homebrew/var/mysql/` (Homebrew), 133 users including 88 `demo_*` accounts, i.e. the local demo database. Production was not touched.

Applied to local `kpi_scorecard` with `prisma migrate deploy`:

1. `20260925160000_shared_rate_limit_buckets` (outstanding from before F1)
2. `20260926090000_f1_resource_operating_model` (F1)
3. `20260927090000_f2_scoring_ownership` (F2, applied at the end, after it had passed on the disposable clone)

Status afterwards: "Database schema is up to date". Row counts were unchanged (74 assignments).

## Architecture

```
Performance                                   Resource (F1 public contract)
───────────                                   ─────────────────────────────
scoringOwnershipCore   pure decision  ◄──┐
scoringOwnership       resolver + authorize ──► resolveEffectiveResourceContexts(userIds, date)
scoringQueue           My scoring work / reminders / problems
scoring.submitWeeklyScore  enforces + snapshots
scoreOverride          Management override (revisioned)
```

Performance reads **no** assignment, team or project table. Core lookups it does use: users (active state, direct manager), roles (Head of Delivery), review periods, weekly scores. A unit test asserts the resolver never touches `projectResourceAssignment` / `projectTeam` / `project`.

## Resource Contract Usage

`resolveEffectiveResourceContexts(userIds, date)` (batch, three queries in total) was added to the F1 public contract, plus two fields on the responsible Team Lead: `isActive` and `leadsProject` (currently leads an active team on that assignment's project). This is the minimal extension needed to enforce "exists, is active, leads a team on that project" without Performance querying Resource tables. `resolveEffectiveResourceContext` (single) now delegates to the batch. One F1 test expectation was updated for the two new fields; nothing else in F1 changed and the F1 DB reconciliation still passes 52/52.

## Ownership Date Rule

`ReviewPeriod` has no dedicated evaluation date, so the period's end is used, as specified — as **`endDate − 1 ms`**. In this codebase `endDate` is exclusive (`findCurrentReviewPeriod` uses `endDate > now`). Evaluating exactly at `endDate` would let a change that takes effect on the *next* period's first instant leak backwards: with a move effective on Monday 00:00, the week that ended at Monday 00:00 would already belong to the new team. With `endDate − 1 ms` that week stays with the old owner and the next one moves. Tested in both unit and real-MySQL scenarios (a period ending exactly on the boundary keeps the old owner).

It is *not* the current date, the submission time, the latest assignment or current team membership. A change that takes effect part-way through a period is decided by the state at the period's last instant.

## Single-Project Scoring

One effective assignment ⇒ its responsible Team Lead, taken from the F1 context (the assignment's stored Team Lead; the project team's lead only for legacy rows without one). Fails closed with a specific error if there is none, the lead is inactive, the lead no longer leads a team on that project, or the lead is the resource. The generic reporting manager is never used here.

## Shared-Resource Scoring

Two or more effective assignments ⇒ the Head of Delivery, one owner and one score. No per-project, weighted, averaged or multi-scorer scoring exists. Project Team Leads are denied. Because the Head of Delivery is top of hierarchy, the existing rule auto-approves their scores (no approver above them); this is existing behaviour, now reachable for shared resources.

## Bench Scoring

Unchanged: no effective assignment ⇒ the person's direct manager (`reportsTo`), exactly the pre-F2 rule; it fails closed if there is no active manager. A future-only assignment is still Bench. No fake project, no change to Bench semantics.

## HOD Resolution

There is no dedicated HOD flag in Core, so the existing representation is used: the **active, non-suspended user(s) whose Staff Role has `isTopOfHierarchy`** (that role also defines "no manager, never scored, sees the whole organisation"). Nothing is hard-coded. Zero such users ⇒ `HOD_NOT_CONFIGURED`; more than one ⇒ `HOD_AMBIGUOUS`; both fail closed with a message. In the local demo data exactly one exists.

## Historical Ownership Snapshot

Additive columns on `WeeklyScore`, written **once**, when the review is first created:

`scoringOwnerId`, `scoringOwnerType` (`TEAM_LEAD` | `HOD` | `MANAGER_FALLBACK` | `LEGACY`), `scoringResourceState` (`SINGLE` | `SHARED` | `BENCH`), `scoringOwnershipDate`, `scoringProjectId`, `scoringProjectName`, `scoringProjectCount`, `scoringTeamLeadId`, `scoringDevelopmentManagerId`.

Resubmission never writes these fields (asserted by tests). Existing reviews are authorised against `scoringOwnerId`; old reviews backfilled as `LEGACY` use `scorerId`. The explanation ("Responsible Team Lead — Artea", "Head of Delivery — shared across 2 projects", "Direct manager — not assigned to a project", "Recorded before dynamic scoring ownership") is rendered from the stored snapshot and never exposes ids.

## Transfer Behavior

Real MySQL, using the F1 `moveResource` service: Artea/TL-A → CB Bank/TL-C effective on a period boundary. The period ending on the boundary → TL-A; later periods → TL-C. The review already created under TL-A keeps `scoringOwnerId = TL-A` and Artea after the move. The new Team Lead is denied on the old review; the old Team Lead is denied on the new period. A future assignment or future change has no effect before its effective date.

## Team Lead Change Behavior

Real MySQL, F1 `changeAssignmentTeamLead` effective mid-timeline: periods before → TL-A, after → TL-B, same project.

## Shared/Single Transitions

Real MySQL: Artea 50% throughout, CFG 50% only for a window. Period before the window → TL-A (the future CFG assignment is not effective yet); periods inside → HOD; the period after → TL-A again. Reviews created in each state keep their own owner.

## Authorization

Ownership is enforced in three places: the scoring page and server action (`authorizeScoring`), and — as the authoritative gate — inside `submitWeeklyScore`, so a direct call cannot bypass it. The existing `canViewPerformanceDetail` capability is still required; a Resource Manager without it is denied. An existing review is governed by its stored owner (checked *before* the "already finalised" message). A person can never score themselves. Tests cover: correct Team Lead allowed; wrong Team Lead, project Team Lead on a shared resource, new Team Lead on an old-owner review, old Team Lead on the new period, ordinary Employee, and Resource Manager without Performance capability — all denied; HOD on a shared resource allowed.

The page previously authorised by `target.reportsToId === user.id`; that check is gone from scoring.

## Management Visibility

New **All scores** (`/performance/scores`, sidebar under Organization) for `canManagePerformance` — the existing Management performance capability that already gates organisation-wide Performance scope and Calibration. Lists every score with scorer, ownership reason, status, score and an "Adjusted" marker, filterable by period, plus a panel of people whose owner cannot be resolved (configuration problems). Not granted from `isAdmin`, role names or navigation.

## Management Override

`overrideScore(actor, { weeklyScoreId, ratings, comment?, reason })`, opened from the score detail page:

- requires `canManagePerformance` and a written reason (≥ 10 characters, enforced server-side even if the form is bypassed);
- changes KPI ratings (and optionally the comment) of any existing score, including an Approved one; status, approval steps, scorer and the ownership snapshot are **not** touched;
- recomputes the average; clears the employee's acknowledgement so they see the changed result;
- guarded by the review's revision number (concurrent edits fail).

## Review Revision / Audit

The existing architecture is used: `revision` increments and the prior state is appended to `revisionHistory`, as a `MANAGEMENT_OVERRIDE` entry containing the previous ratings/score/comment/status/scorer/owner type, the actor, the reason, the time and the resulting values. New columns `lastOverriddenById/At/Reason` allow the "Adjusted" markers. The audit row (`SCORE_MANAGEMENT_OVERRIDE`, category ADMIN) carries actor, target user, review period, original scorer, ownership type, status, reason, before/after and revision, written inside the same Serializable transaction — a real-MySQL test forces the audit write to fail and confirms the score and history roll back. The history and ownership are shown on the detail page, on the employee's own history and on the approval page ("Adjusted by Management on …: reason").

## Notifications

- **Unscored-work reminders** now go to the dynamic owner (Team Lead for one project, HOD for shared, stored owner for a review sent back) — not to a generic manager, and only one recipient per person. Idempotency keys are unchanged.
- **Submission / rejection**: an approval request still goes to the scorer's approval chain and a rejection to the scorer; since the scorer is the stored owner, this already follows ownership.
- Transfers do not reroute anything for reviews that already exist; the stored snapshot decides.
- Not changed: requests/concerns (still routed to line manager and top of hierarchy) and email/in-app for management overrides (none is sent).

## Migration

`20260927090000_f2_scoring_ownership` — additive: 12 nullable columns, two enums, two indexes, two foreign keys on `WeeklyScore`, plus an idempotent backfill that classifies every pre-F2 review `LEGACY` with `scoringOwnerId = scorerId`. Nothing existing is altered or dropped.

Disposable verification (`xone_f2_verify`): a clone of the local demo database with four synthetic pre-F2 reviews inserted (approved, pending, rejected with revision history, and one with no review period) before migrating. After migration: identical row counts (scores, items, approval steps, periods, assignments, projects, users) and identical SHA-256 checksums of review content, score items and F1 assignment data; 4/4 reviews `LEGACY` with owner = scorer; no schema drift. Details in `.xone/f2-migration-verification.json`.

## Unit / Behavioral Tests

| File | Covers |
|---|---|
| `f2ScoringOwnershipCore.test.ts` (20) | single, shared, future assignment, transfer, Team Lead change, single→shared→single, Bench, self-scoring, missing/ambiguous HOD, inactive/non-leading lead, date rule — built through the real F1 context builder |
| `f2ScoringAuthorization.test.ts` (15) | resolver uses the F1 contract only, F1 failure fails closed, who may score (each denial case), queue is ownership-based, problems reported |
| `f2SubmitAndOverride.test.ts` (12) | snapshot on creation, HOD snapshot, non-owner and unresolved rejected, resubmission keeps original owner and revision, new Team Lead denied, legacy review; override creates revision, keeps scorer/approvals, audits before/after, needs reason/capability, concurrency, repeated overrides |
| `f2ActionAuthorization.test.ts` (6) | Resource Manager without Performance capability denied, wrong Team Lead denied, owner allowed, override action Management-only |

Existing tests adjusted (intent kept): the two tests that call `submitWeeklyScore` mock the new resolver; the two reminder tests mock the owner-based queue and now assert that it is called with the review-period identity instead of the old hierarchy query; one F1 context expectation gained the two new fields. Mutation checks (shared threshold, end-of-period date, the stored-owner gate) made the unit and real-DB tests fail, then were reverted.

## Real MySQL Verification

`npm run test:db` (`vitest.db.config.mts`, refuses any database not named `xone_f2_*`, truncates it): **10 scenarios pass** against `xone_f2_dbtest` using the real F1 services — effective transfer boundary with authorisation and snapshot preservation, rejected-review resubmission after a transfer, Team Lead change boundary, single→shared→single, Bench and F1 contract, HOD ambiguous/missing and inactive/self Team Lead fail-closed, Management override with revision/audit, override atomicity (audit failure rolls back), and owner-based unscored work. Results: `.xone/f2-real-db-results.json`. These are excluded from the default `npm test`.

## Browser Validation

Full record: `.xone/f2-browser-validation-results.json`. Disposable `xone_f2_browser`; the F1 admin UI made the Resource changes. Passed: Team Lead sees only their resource, scores it, is denied another Team Lead's and the shared resource, and is denied after the transfer while TL-C takes over; HOD sees and scores shared resources, not single-project ones; Management sees all scores, opens one, sees the original scorer and history, cannot override without a reason (server-side), overrides a pending and an approved score with revision and audit; an Employee cannot reach any of it. The critical acceptance scenario ran end to end: TL-A review → move to TL-C → old review stays TL-A, next period TL-C → second concurrent project → next period HOD, all three reviews visible in the ledger with their own owners. The passage of time between periods was simulated (previous period closed, next inserted with a window containing "now").

## F1 Regression

All F1 unit tests remain in the 506; the F1 read-only reconciliation was re-run against its disposable database after the F2 changes: **52/52 pass** (`.xone/f2-f1-regression-db-results.json`). Development-Manager, 1–5 Team Lead, Team Lead-required assignment, future moves, Team Lead changes, cancel scheduled change, My Projects visibility, Shared/Bench derivation and `resolveEffectiveResourceContext` are exercised there and in the F2 scenarios (which drive the real F1 move/change services).

## Quality Gates

| Gate | Result |
|---|---|
| Tests before F2 | 453 |
| Tests added (default suite) | 53 |
| Tests after F2 (`npm test`) | **506 passed** |
| Real-MySQL scenarios (`npm run test:db`) | 10 passed (separate config) |
| `npx tsc --noEmit --incremental false` | PASS |
| `npx tsc -p tsconfig.test.json --noEmit` | PASS |
| `npx prisma validate` | PASS |
| `npm run lint` (ESLint) | PASS, 0 warnings |
| `npm run build` (Turbopack) | PASS |
| `npm run build -- --webpack` | PASS |

Builds ran in copy-on-write clones so the dev server already running from the repository (port 3001) was not disturbed.

## Files Changed

New

- `prisma/migrations/20260927090000_f2_scoring_ownership/migration.sql`
- `src/lib/performance/scoringOwnershipCore.ts`, `scoringOwnership.ts`, `scoringQueue.ts`, `scoreOverride.ts`, `scoreRevisions.ts`
- `src/app/performance/scores/page.tsx`, `[scoreId]/page.tsx`, `[scoreId]/actions.ts`
- Tests: `src/lib/f2ScoringOwnershipCore.test.ts`, `f2ScoringAuthorization.test.ts`, `f2SubmitAndOverride.test.ts`, `f2ActionAuthorization.test.ts`, `f2ScoringOwnership.db.test.ts`
- `vitest.db.config.mts`, `src/lib/dbTestSetup.ts`, `scripts/f2-seed-browser.ts`
- `.xone/XONE_V1_F2_SCORING_OWNERSHIP.md`, `f2-browser-validation-results.json`, `f2-real-db-results.json`, `f2-migration-verification.json`, `f2-f1-regression-db-results.json`

Modified

- `prisma/schema.prisma`, `package.json` (`test:db` script), `vitest.config.mts` (excludes `*.db.test.ts`)
- `src/lib/scoring.ts` (ownership gate + snapshot), `src/lib/reminders.ts` (owner-based)
- `src/lib/resource/effectiveContext.ts`, `effectiveContextCore.ts`, `public.ts` (batch + Team Lead validity)
- `src/app/team/page.tsx` (My scoring work), `src/app/team/[userId]/page.tsx`, `actions.ts`
- `src/components/ScoreHistoryList.tsx`, `src/app/approvals/[scoreId]/page.tsx`, `src/components/Nav.tsx`
- Tests: `finalBlockerWorkflow.test.ts`, `p3cNotificationEvents.test.ts` (resolver mock), `p3cReminders.test.ts`, `p3cReminderPersistence.test.ts` (owner-based queue), `f1EffectiveContext.test.ts` (new fields)

## Remaining Conditions

1. **Team Lead data must exist before enabling for real staff.** A single-project person with no responsible Team Lead cannot be scored (fail closed, with a message naming the project). F1 did not backfill one, so in the local demo data all 74 assignments are without a Team Lead and nobody on a project could be scored until an administrator sets one. The same applies to production. People with no project (Bench) are unaffected. The All scores page lists who is blocked and why.
2. **Ownership at the end of the period decides.** A change that takes effect mid-period moves that period's score to the new owner; the earlier reviews are never touched.
3. **HOD reviews auto-approve** (existing top-of-hierarchy rule). If HOD scores should be approved by someone, that is a new rule.
4. **Two or more Heads of Delivery break shared-resource scoring** by design (`HOD_AMBIGUOUS`); the local demo has one.
5. **No new capability.** Overrides use `canManagePerformance`; anyone holding it can override. A stricter, separate capability would be an additive change.
6. The scoring page still works on the *current* review period only (unchanged); the queue is computed for that period.
7. Requests/concerns and Team Lead 360 still use the reporting line / team membership (out of F2 scope).
8. Overriding clears the employee's acknowledgement and sends no notification.
9. Period roll in the browser run was simulated; the exact boundary is proven by the real-MySQL tests.
10. Disposable databases left for inspection: `xone_f2_verify`, `xone_f2_dbtest`, `xone_f2_browser`.

## F3 Readiness

Leave & Availability can plug into the F1 effective context without touching F2: ownership only reads assignments, so leave should not change who owns scoring unless that is decided explicitly. F3 should first decide whether a person on leave affects "effective project" (and therefore Shared/Single ownership), and how a Team Lead on leave is handled (F2 currently requires an active user, not an available one).

## Final Recommendation

1. Review and commit F2.
2. Before any production rollout: populate the responsible Team Lead on existing assignments (and Development Manager/Team Leads on projects), then confirm the All scores page shows no unresolved owners for the current period.
3. Plan the production migration separately (additive; mind the TiDB non-transactional DDL note). Nothing here touched production.
4. Decide items 3 and 5 above (HOD approval; a dedicated override capability) if the defaults are not what you want.

## Final Verdict

XONE V1 F2 VERIFIED — READY FOR LEAVE & AVAILABILITY
