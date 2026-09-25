# XOne V1 — Targeted Independent Final Re-Audit

## Verdict

**XONE V1 NOT YET MATURE.** The requested gates pass except the ordinary build's external Google Fonts fetch, and most named remediation paths are present. A remaining High review-identity defect can consume an ambiguous legacy score for a different ReviewPeriod. This is a code/data-integrity blocker, not a database-verification condition.

This is an evidence-based re-audit of the current working tree. The same agent implemented the preceding remediation, so it cannot claim personal independence. The prior reports were treated as claims and were checked against source, executable probes, and fresh gate results. No application code, tests, migrations, or documentation were changed by this re-audit.

## Executive Summary

The new schema and normal score creation use ReviewPeriod ID, and nonweekly labels no longer enter weekly-only formatters. Interval capacity, terminal request transitions, request-detail authorization, root lifecycle checks, migration/seed guards, AI output semantics, CSV encoding, and documentation have substantive fixes. The legacy weekly fallback in `submitWeeklyScore`, however, selects any unlinked score for the target user and ISO week without proving which period it belongs to. The migration intentionally leaves duplicate-label weekly history unlinked. A later submission for a different period in that same week can therefore block a legitimate review or reassign a rejected historical score. RA-01 below remains High.

## Quality Gates

| Gate | Fresh result |
| --- | --- |
| Application TypeScript — `npx tsc --noEmit --incremental false` | PASS, exit 0 |
| Test TypeScript — `npx tsc -p tsconfig.test.json --noEmit` | PASS, exit 0 |
| Prisma — `npx prisma validate` | PASS, schema valid, exit 0 |
| ESLint — `npm run lint` | PASS, exit 0, 0 errors, 0 warnings |
| Tests — `npm test` | PASS, 40 files, 345 passed, 0 failed, 0 skipped, exit 0 |
| Webpack Build — `npm run build -- --webpack` | PASS, compiled, TypeScript and 42/42 static-page work units completed; `/resources/requests/[requestId]` listed |
| Normal Build — `npm run build` | FAIL, exit 1; **EXTERNAL / ENVIRONMENT FAILURE** fetching Geist and Geist Mono from `fonts.googleapis.com`, with no application compile error reported |

The tree is extensively modified and untracked; these results apply to this local tree, not a commit or deployment.

## FA-01 ReviewPeriod Identity

`WeeklyScore` now has `@@unique([targetUserId, reviewPeriodId])`, a nonunique legacy ISO-week index, and a `Restrict` ReviewPeriod relation. New submissions select by `(targetUserId, reviewPeriodId)` and set `isoWeek` using `isoWeekOf(reviewPeriod.startDate)`. The migration backfills only weekly labels having exactly one ReviewPeriod and leaves ambiguous/nonmatching rows nullable; it replaces the old `(targetUserId, isoWeek)` unique index and restrictive FK. No live migration was run. Source: `prisma/schema.prisma`, `prisma/migrations/20260923190000_review_period_identity/migration.sql`, `src/lib/scoring.ts`.

The four frequency submission tests and rendering tests pass. `scorePeriodLabel` uses the related display label, and a source search found no remaining runtime call passing a score label into `isoWeekLabel` or `isoWeekMonthKey`. Approval and return use the period label; an approval notification failure is caught after its transaction commits. Same-label, different-ID creation is exercised with mocked Prisma calls and is supported by the new unique key; actual MySQL constraint behavior remains unverified.

**Residual blocker RA-01:** `submitWeeklyScore` falls back for *every* weekly period to `findFirst({ targetUserId, reviewPeriodId: null, isoWeek: isoWeekOf(period.startDate) })`. It does not require an unambiguous legacy-period match. Two distinct nonoverlapping weekly periods may share one ISO week (and even a display label); `createReviewPeriod` rejects overlap, not this case. The migration leaves the old row unlinked when its label occurs on both periods. Submitting the later period then finds that earlier row by week alone: a PENDING/APPROVED row blocks the new review, while a REJECTED row is revised and its `reviewPeriodId` overwritten with the later ID. A prior revision snapshot does not make that cross-period reassignment correct. The existing same-label test mocks `findFirst` as `null`, so it does not exercise this case. This violates the requested safe treatment of ambiguous legacy rows.

## XA-08 Historical Revisions

On rejected resubmission, the transaction appends the **existing** revision before replacing score items and approval steps. The captured data include template ID/version, reviewPeriodId, role/department IDs and names, manager, scorer, score items with evidence, structured comments, acknowledgment, rejection, and approval-step state. `finalBlockerWorkflow.test.ts` invokes the command with prior values and verifies the serialized snapshot. This closes the specified prior-snapshot omission in code. The RA-01 fallback can still attach an otherwise complete snapshot to the wrong active period.

## XA-10 Interval Capacity

An independent pure-function probe of an existing 100% assignment from February 1 to March 1 and a proposed 50% assignment from January 1 to April 1 returned `isOverallocated: true`, maximum **150%**, conflict boundary February 1, and conflicting assignment ID 7. `assessIntervalCapacity` evaluates proposed start and every existing start/planned/actual release boundary strictly before the proposed end. The end is exclusive under centralized `isAssignmentEffective` semantics; it need not be sampled because the proposal has ceased to count there.

Create and update perform a precheck and a transactional recheck. Candidate allocation rechecks the persisted proposal against assignments inside its transaction and rejects newly exceeded confirmation limits. Assignment import calls guarded create; bulk assign calls guarded create after its own check; bulk transfer checks the full target interval after modeling source release. The capacity/import/bulk-assign and candidate-staleness tests are behavioral mocks. Bulk transfer's new interval path was source-inspected but has no targeted behavioral test. Real MySQL serialization/concurrency remains unverified. RA-02 records a separate confirmation-amount gap for direct create/update.

## XA-09 Request/Candidate Integrity

Ordinary review accepts only REQUESTED; ordinary reject accepts REQUESTED or UNDER_REVIEW. Both use expected-state `updateMany` within a transaction. Cancel accepts REQUESTED, UNDER_REVIEW, or PARTIALLY_FULFILLED only. Thus FULFILLED, CANCELLED, and REJECTED cannot be moved by these ordinary commands; the mocked review/reject tests assert the expected-state predicates and failed transition. There is no targeted cancel behavior test for all three terminal states. Candidate fulfillment verifies request association, candidate state, headcount, duplicate allocation, and current interval capacity transactionally. Its stale-capacity test aborts before assignment creation.

`reconcileRequestStatus` is an exported helper without a production caller found in the current tree; unlike the ordinary commands, it can derive a new status for a terminal request that has assignments. It is a latent state-policy concern rather than evidence that a live ordinary action reopens a terminal request.

## XA-34 Team Lead Request Journey

The webpack route table includes `/resources/requests/[requestId]`. The server page calls `requireUser`, validates the ID, loads the request, and returns not-found unless `canViewRequestDetail` permits the creator or current team lead with `canCreateRequest`, or an actor with `canManageRequests`/`canViewAllRequests`. A mocked page/action test renders the creator and current lead, denies an unrelated lead, permits a manager, checks the list link, and checks the create redirect to the same detail URL. Browser navigation and live database behavior were not exercised.

## FA-02 Root Lifecycle

Suspend, unsuspend, deactivate, and reactivate all call `assertRootTargetAllowed` after reading the target. It denies limited delegated operators for explicit or legacy root targets and permits an explicit Super Admin acting on another root. Action-level mocked tests cover all four deny/allow paths. No root lifecycle bypass was found in the targeted paths.

## FA-04 Migration Guard

`scripts/verify-migrations.sh` requires `XONE_MIGRATION_VERIFY=true` and an explicit development/test `NODE_ENV` before invoking a shared parser. The parser accepts only a MySQL/MariaDB URL whose **decoded pathname database name** matches `xone_verify_` plus a nonempty alphanumeric/underscore suffix. An independent harmless Node probe rejected `mysql://user:pass@xone_verify_host/production_db` and accepted `mysql://user:pass@localhost/xone_verify_test`. Existing shell-test coverage verifies the hostile hostname exits before Prisma. The positive probe called the parser only; no migration command was executed.

## XA-36 Seed Safety

The Resource seed checks environment, destructive flag, disposable flag, and database-name guard before constructing a Prisma adapter. Its `main` reads active users and validates the minimum user count and the fixed project/skill source-list counts before the first `deleteMany`. Missing-prerequisite tests invoke the guard. No seed or destructive database operation was run. Actual source-record/database compatibility is a deployment verification item.

## Analytics / AI Input Semantics

The workforce analytics page maps a valid `skillId` query input into `filters.skillIds`. AI `searchWorkforce` no longer advertises unused project/skill inputs, and `getTeamLead360` no longer advertises a `teamLeadId`; executor validation rejects the removed argument. AI `searchResources` resolves its advertised department name to an ID and returns no matches when an advertised role/skill/department name cannot resolve. Tests invoke the registered tools for removal and department resolution. No silent ignore was found for these specified inputs.

## AI Zero / Failure Semantics

`getPerson360` uses an explicit `currentScore === null` check, preserving zero as `0%`. Rejected optional Performance, skill, and resource-history reads return `{ status: "UNAVAILABLE" }`; a failed primary Resource read returns an unavailable result. Mocked `executeAITool` tests exercise zero and injected optional failures. No live provider response was tested.

## Resource CSV

`resourceExport.toCSV` delegates to the central `toCsv`. An independent probe showed apostrophe-prefix neutralization for `=1+1`, `+CMD`, `-1+2`, and `@SUM(A1:A2)`; commas and quotes were CSV-quoted/escaped, while CR and LF became spaces. A behavioral encoder test covers the same classes. The Resource formatter remains internal/unwired, as the documentation now says.

## Import Identity Resolution

`resolveProjectManager` uses exact username or email matches first, rejects multiple stable matches, then accepts only one exact `fullName`; ambiguous and unmatched/partial names reject the row before project creation. The ambiguous-name branch has a mocked command test. Exact username, exact email, unique full name, and partial-name rejection were source-inspected but lack separate behavioral tests; MySQL collation-specific equality was not tested. The prior partial-name `contains` selection is gone.

## Review History

`ScoreHistoryList` filters by actual ReviewPeriod date overlap or legacy ISO weeks, asks Prisma for descending related period start and submitted date, and applies `take: 50`. It sorts the returned rows by actual period start for display and does not parse arbitrary labels. Mocked rendering tests cover all four frequencies, zero score, the query shape, and identical-label ordering. The 50-row limit is real; no live database ordering/cost probe was made.

## Documentation Truthfulness

`docs/XONE_V1_CAPABILITIES.md` and `docs/XONE_V1_FEATURE_INVENTORY.md` now classify Resource import/export as internal support without connected user-facing route/page. The inventory lists the implemented Team Lead request detail route. These specific prior misstatements are corrected. The broad capability document's generic Admin persona row remains imprecise for a limited delegated AdminRole, but it is not a new release blocker from this remediation.

## Security Regression Review

Targeted source review found server authorization at the new detail route, scoped request actions, shared root-target checks, AI route/tool capability and row-scope checks, session-backed `requireUser`, and the pathname-based migration/seed guard. No new IDOR, Performance/Resource scope leak, root privilege escalation, session bypass, or AI authorization bypass was demonstrated in those paths. RA-01 is a review-integrity finding, not an unauthorized data-read finding. No penetration, browser, or live database test is claimed.

## Test Coverage

The 345 passing tests include behavioral execution for period-ID submission and four frequency labels, prior revision snapshot, history rendering, nonweekly approval/return notification labels and post-commit notification failure, pure interval math, direct create/update/import/bulk-assign conflict, stale candidate allocation, review/reject expected-state predicates, request-detail authorization/links/redirect, four root lifecycle actions, guard/parser and seed prerequisites, AI zero/unavailable, CSV, and ambiguous manager name. These are predominantly mocked database tests, not merely source-text assertions.

Material gaps for this targeted request are the ambiguous legacy weekly fallback (RA-01), direct confirmation worsening (RA-02), bulk-transfer behavior, all three cancel terminal states, positive shell guard progression without Prisma, and the other four manager-identity branches. No real MySQL migration, transaction race, browser, provider, or email delivery test was performed. Existing source-text assertions elsewhere in the suite should not be treated as runtime proof.

## Remaining High Findings

| Prior ID | Classification | Targeted result |
| --- | --- | --- |
| XA-06 | **OPEN CODE DEFECT** | New ID-based review flow works, but RA-01 can misassociate or block ambiguous legacy weekly history. |
| XA-08 | FIXED IN CODE | Prior rejected-review fields are serialized before replacement; runtime mock verifies values. |
| XA-09 | FIXED IN CODE for ordinary transitions/candidate allocation | Expected-state predicates and capacity recheck are present; real concurrency is external verification. |
| XA-10 | FIXED IN CODE for interval detection and listed entry points | 150% probe and source/test tracing pass; real transaction races are external verification. |
| XA-19 | FIXED IN CODE | Internal Resource CSV uses central safe encoder; live Resource export remains unwired and correctly classified. |
| XA-22 | PARTIAL COVERAGE / EXTERNAL VERIFICATION CONDITION | Substantive behavioral mocks now exist, but they miss RA-01, selected path branches, and real database/browser behavior. |

## Remaining Medium Findings

FA-02, FA-04, and XA-36 are fixed in code for their scoped checks. XA-14/25 ignored inputs, AI zero/unavailable, Resource CSV, and documentation truthfulness are also fixed for the audited claims. RA-02 is a newly observed Medium confirmation issue. The unused `reconcileRequestStatus` terminal-state policy and delegated-Admin wording are lower-priority residuals. None should be confused with successful live database verification.

## New Findings

**RA-01 — HIGH — Ambiguous legacy weekly score can be attached to another ReviewPeriod.** The migration leaves duplicate-label weekly matches unlinked, but `src/lib/scoring.ts` lines 267–279 later chooses an unlinked score using only `(targetUserId, isoWeek)`. Distinct nonoverlapping periods in one ISO week are allowed by `createReviewPeriod`. A PENDING/APPROVED legacy row blocks the wrong period; a REJECTED row is updated and assigned the new period ID. This is a deterministic source-path finding with no live database execution. Require an unambiguous period association before adoption; otherwise leave the row legacy and create a separate period-ID review.

**RA-02 — MEDIUM — Direct over-allocation confirmation is not bound to the displayed maximum.** `createAssignmentWithConfirmation` and `updateAssignmentWithConfirmation` display a maximum on an initial check, but the confirmed write accepts any higher transactional maximum when `confirmed`/`allowOverallocation` is true. If another assignment appears between presentation and confirmation, the operator may approve a materially smaller total than is persisted. Candidate fulfillment does bind its confirmed maximum. This source-derived race has no behavioral test or live concurrency probe.

## External Conditions

**DATABASE MIGRATION VERIFICATION OUTSTANDING.** Fresh and upgrade migrations, backfill/uniqueness/FK behavior, rollback, and transaction/concurrency probes need a genuinely disposable MySQL/MariaDB database. The current script guard was tested without executing migrations. Distributed AI/login throttling is required before multi-instance deployment. The ordinary Turbopack build needs Google Fonts network access or locally packaged fonts. Browser persona journeys, provider responses, and email delivery/failure smoke tests remain deployment checks.

## Final Recommendation

Do not issue a maturity sign-off on this tree. Close RA-01 and re-test ambiguous legacy weekly rows against distinct same-week ReviewPeriods, including PENDING, APPROVED, and REJECTED history. Bind direct over-allocation confirmation to the amount actually confirmed, then repeat the targeted gates and behavioral probes. After code closure, use a disposable database for migration and concurrency verification; obtain a personally independent review because this agent performed the preceding implementation.

XONE V1 NOT YET MATURE
