# XOne V1 RC1 Validation

## Overall Result

**Not ready for promotion.** The code and disposable MySQL integrity gates are largely green, but the required six-persona browser, live SMTP, and real AI-provider checks were not completed. The default Turbopack build also fails on this host. This report distinguishes verified behavior from conditions and unrun checks; it is not a production authorization.

## Candidate Revision

- Branch: `main`; HEAD: `dc2a7080c091d6972ef35abf9329afa54e526e0a`.
- Build/validation date: 2026-09-24 (Asia/Karachi).
- Node `v22.15.0`; npm `10.9.2`; Prisma and client `7.9.1`; local MySQL `9.7.1` (version recorded during database setup).
- The starting worktree was dirty. Its **259 porcelain entries** are recorded verbatim in [RC1_CANDIDATE_STATUS.txt](RC1_CANDIDATE_STATUS.txt), and the existing changed/untracked files at capture time have SHA-256 hashes in [RC1_CANDIDATE_SHA256.txt](RC1_CANDIDATE_SHA256.txt). These snapshots predate this report itself. No RC commit/tag was created because doing so would absorb broad pre-existing changes not authored in this validation. Therefore the SHA manifest, not HEAD alone, identifies the tested tree. Any later edit requires gate reruns and a new manifest.
- Narrow release-validation edits: compare-and-swap protection for scheduled release state/date in `src/lib/resourceReleases.ts`, matching test mock update in `src/lib/p3cNotificationEvents.test.ts`, and self-hosted Geist assets/CSS in `public/fonts/`, `src/app/globals.css`, and `src/app/layout.tsx`. The layout and CSS already contained other uncommitted product changes before this validation; the manifest captures their final contents.

## Baseline Quality Gates

Final rerun after the release edits: application TypeScript **PASS**; test TypeScript **PASS**; Prisma validate **PASS**; ESLint **PASS** (zero errors/warnings); Vitest **PASS** (41 files, 362 tests); webpack production build **PASS** (42/42 static page generation). The same baseline was green before the narrow edits.

## Disposable Database

Only `xone_verify_fresh_rc1` and `xone_verify_upgrade_rc1` were created/used. All destructive migration operations were guarded by `NODE_ENV=test/development`, `XONE_MIGRATION_VERIFY=true`, and the actual URL pathname prefix `xone_verify_`. A guard probe rejected the active database even when a query string attempted to disguise its name. No production or active XOne database was targeted.

## Fresh Migration

**PASS.** The official guarded migration script applied all 25 migrations to an empty `xone_verify_fresh_rc1`. Required user, organization, resource, review, notification, audit, and AI-related schema objects were checked in actual MySQL. A synthetic first root had explicit `isSuperAdmin=true` and `sessionVersion=0`; a duplicate bootstrap key was rejected by MySQL. This verifies uniqueness, not a fully concurrent HTTP bootstrap flow.

## Upgrade Migration

**PASS with a root-identity condition.** An upgrade database was built from the first 18 historical migrations, seeded with synthetic users, legacy scores, projects/teams, active/future/released assignments, open/fulfilled/cancelled requests, notifications, skills, score items, and approval steps. The official guarded procedure applied the remaining seven migrations. Row counts and preserved review content were checked afterward. The seeded legacy `isAdmin=true` account remained `isSuperAdmin=false` by design: an operator must attest and explicitly promote the actual legacy root before cutover; migration did not guess root identity.

## ReviewPeriod Backfill

**PASS.** The unique `2026-W01` PENDING legacy score linked to the matching WEEKLY period while retaining comment/items/step. The ambiguous `2026-W02` APPROVED score and nonmatching `2026-W03` REJECTED score remained unlinked, with content and revision preserved. Same user and same display label in two different periods produced two legal scores; duplicate user plus period was rejected.

## Database Constraints

**PASS for probed constraints.** MySQL rejected duplicate bootstrap key, duplicate score target/period, duplicate notification idempotency key, and deletion of referenced review period, template, role, and project. Session version defaulted to zero. Distinct period identities with the same label were accepted. A probe initially assumed project-team deletion must be rejected, but the schema intentionally specifies `SET NULL`; that optional expectation was a test-harness error, not an application failure. This was not an exhaustive every-FK matrix.

## Audit Atomicity

**PASS for representative operations.** A temporary MySQL trigger made `AuditLog` insertion fail. Actual project update, assignment creation, candidate allocation, and review approval each rolled back their business mutation. A representative password/session-version transaction using the production audit helper also rolled back. The trigger was removed. The password-reset *server action* itself was not run in this fault-injection harness.

## Review Concurrency

**PASS for approval/return conflict.** Real MySQL concurrent `approveScoreAction` and `requestChangesAction` yielded one committed transition, one stale-step failure, one matching approval-step state, and one decision audit. The distinct rejected-resubmission-versus-approval race was **NOT RUN**.

## Allocation Concurrency

**PASS.** With an existing 60%, concurrent +30% and +40% creates committed only one assignment (total 100%); the other transaction conflicted. The interval probe found maximum 150% for existing 100% Feb 1–Mar 1 plus proposed 50% Jan 1–Apr 1. A confirmed 120% preview worsened to 150% before commit and returned `ALLOCATION_CHANGED_RECONFIRM` without writing the target assignment.

## Candidate Concurrency

**PASS.** Allocation rechecked a candidate after capacity was consumed and rejected it. For a headcount-one request, two concurrent candidate allocations yielded one committed assignment and `FULFILLED`, with no over-fulfillment. Ordinary review, reject, and cancel commands could not reopen synthetic `FULFILLED`, `CANCELLED`, or `REJECTED` requests in MySQL.

## Release Concurrency

**PASS after RC-High fix.** A real race initially showed the release worker could process a stale due date after that date was moved into the future. `scheduleRelease`, `changeReleaseDate`, `cancelScheduledRelease`, and `processDueReleases` now compare expected row version/date/status before mutation. The same real-DB repro then processed zero releases and retained `RELEASE_SCHEDULED` with the new future date.

## Authentication / Session

**PASS for disposable-data session checks; browser login NOT RUN.** A signed token resolved the synthetic user, then `getCurrentUser` rejected it after session-version increment, suspension, and deactivation. The account fields were restored after the probe. Process-local throttle blocked after five failures and allowed access after clearing; no distributed claim is made. A full HTTP login/password-reset flow was not run.

## Root Protection

Unit/behavior tests cover delegated-root lifecycle denial and explicit root policy. MySQL confirmed an explicit bootstrap root and fail-closed legacy root migration. A six-operation delegated-operator browser/HTTP lifecycle exercise was **NOT RUN**.

## Employee Browser Smoke

**NOT RUN.** No controlled browser persona session against the disposable database was established; login, Performance histories, assignments, Attention, AI, and logout remain unverified in browser.

## Team Lead Browser Smoke

**NOT RUN.** The build includes `/resources/requests/[requestId]`, but route generation does not prove navigation or workflow behavior.

## Resource Manager Browser Smoke

**NOT RUN.** Real MySQL assignment/candidate/release service races passed, but the actual pages and reconfirmation UX were not exercised in browser.

## Performance Manager Browser Smoke

**NOT RUN.** Template/period/review/calibration/analytics UI workflows remain unverified in browser.

## Management Browser Smoke

**NOT RUN.** Management 360, cross-module analytics, Attention, Ask XOne, and partial/unavailable UI behavior remain unverified in browser.

## Super Admin Browser Smoke

**NOT RUN.** User/department/role/capability lifecycle UI remains unverified in browser.

## Email Validation

**NOT RUN for live delivery.** No safe test mailbox/provider was confirmed. The requested event matrix, recipient/subject/destination checks, and actual SMTP delivery are open. No mass recipient was used.

## SMTP Failure Validation

**PASS.** With SMTP forced to `127.0.0.1:1` and an `example.invalid` recipient, actual assignment creation committed, its in-app notification persisted with `/resources` destination, and the email failure was logged. This does not establish real delivery.

## AI Provider Validation

**NOT RUN.** No real OpenAI-compatible provider credentials/gateway were configured for this isolated validation. The six requested data-grounded queries and zero-score/unavailable provider behavior remain open at integration level. Existing unit/behavior tests are not substituted for this gate.

## AI Authorization

**NOT RUN against a real provider and persona session.** Existing behavior tests cover scope checks, but no live ordinary-employee AI query was made.

## Import Validation

**CONDITION.** CSV parser correctly handled quoted comma, multiline/escaped quote, and CRLF. Against disposable MySQL, project import resolved manager by exact username and email, rejected an ambiguous display name, and skill import denied catalog creation without permission. Assignment import duplicate and capacity-conflict flows were **NOT RUN** as an end-to-end import; capacity service integrity was separately tested.

## CSV Validation

**PASS.** Actual CSV encoder prefixed apostrophes for `=1+1`, `+CMD`, `-1+2`, and `@SUM(A1:A2)`; parser special-character cases passed.

## Build Validation

The original normal build could not fetch Google Fonts. Geist Sans and Geist Mono are now served from local WOFF2 assets, removing that network dependency. After this edit, TypeScript, lint, tests, and webpack build passed. **Normal `npm run build`: FAIL on this validation host** with a Turbopack internal error while processing `src/app/globals.css`: `creating new process` → `binding to a port` → `Operation not permitted (os error 1)`. The same restriction persisted under the available escalated execution path. This is a host/process sandbox limitation as observed; a normal build in the intended CI/deploy environment is still required before promotion.

## Rate Limiting / Deployment Topology

Intended initial instance count was not supplied, so topology is **CONDITION**. Login and AI limiters are process-local only. The local login five-failure threshold was verified. If deployment is one instance, document/accept this limited policy; if multiple instances, shared limiting is required before production. Neither a single-instance topology nor a distributed limiter is verified here.

## LA-01 Decision

**POST-RC HARDENING, subject to Resource Manager browser smoke.** Assignment edits reject unconfirmed overload; the missing interactive reconfirmation is a usability gap, not a demonstrated unsafe write. If browser smoke shows core editing unusable, reclassify before promotion. Capacity checks must remain intact.

## LA-02 Decision

**FIX BEFORE PRODUCTION if Resource notes may be confidential; otherwise explicitly accept as a documented condition.** Signed confirmation tokens can carry business input in URLs, exposing it to history/logging/referrer surfaces. Use a POST or opaque server-side intent before confidential notes are handled. This is not addressed in RC1.

## New RC Defects

| ID | Severity | Finding | State |
| --- | --- | --- | --- |
| RC1-01 | RC-High | Scheduled-release worker accepted stale due-date state and could release after operator moved date to the future. | **Fixed and real-DB repro passed.** |
| RC1-02 | RC-Medium, release-environment gate | Default Turbopack build fails on host process/port restriction; webpack build passes. | **Open validation condition**; rerun normal build in intended CI/deploy environment. |

No other Critical/High defect was observed in the executed gates. Unrun gates cannot be treated as defect-free.

## Remaining Conditions

1. Run all six browser personas against an isolated candidate deployment and disposable data, including confirmation/resubmission UX and the request-detail route.
2. Run live SMTP event matrix using a safe test mailbox; verify recipient, subject, link, and in-app record.
3. Configure a real AI-compatible test provider and run the requested data-grounded, authorization, zero, and unavailable cases.
4. Complete assignment import duplicate/capacity cases, full HTTP password-reset/root-lifecycle flows, and rejected-review resubmission race.
5. Pass a normal Turbopack build in intended CI/deploy environment, or explicitly choose and validate webpack as the production build mode.
6. Attest/promote the actual legacy root if upgrading; decide deployment instance count and corresponding shared limiter requirement; resolve LA-02 confidentiality policy.
7. Produce a clean, reviewable RC commit/tag or equivalent immutable artifact after all gates pass. Refresh the candidate manifest following any change.

## Release Gate Table

| Required gate | Status | Evidence/limit |
| --- | --- | --- |
| Code audit | CONDITION | Prior targeted audit accepted; RC1 scheduled-release defect fixed; no new full audit. |
| Unit/behavior tests | PASS | 41 files, 362 tests. |
| TypeScript | PASS | `npx tsc --noEmit --incremental false`. |
| Test TypeScript | PASS | `npx tsc -p tsconfig.test.json --noEmit`. |
| ESLint | PASS | 0 errors, 0 warnings. |
| Prisma validate | PASS | Schema valid. |
| Webpack build | PASS | 42/42 generated pages. |
| Normal build | FAIL | Turbopack process/port permission error on host. |
| Fresh migration | PASS | 25 migrations on empty disposable MySQL. |
| Upgrade migration | PASS | Historical 18 + final 7 migrations on synthetic legacy data. |
| Legacy backfill | PASS | Unique linked; ambiguous/nonmatching unlinked. |
| DB constraints | PASS | Probed unique/FK/idempotency/default invariants. |
| Approval concurrency | PASS | One legal transition, one stale failure. |
| Allocation concurrency | PASS | 60+30/+40 and interval/reconfirmation probes. |
| Candidate concurrency | PASS | Staleness/headcount probes. |
| Release concurrency | PASS | Stale-date repro after fix. |
| Employee browser smoke | NOT RUN | No isolated browser persona session. |
| Team Lead browser smoke | NOT RUN | No isolated browser persona session. |
| Resource Manager browser smoke | NOT RUN | No isolated browser persona session. |
| Performance Manager browser smoke | NOT RUN | No isolated browser persona session. |
| Management browser smoke | NOT RUN | No isolated browser persona session. |
| Super Admin browser smoke | NOT RUN | No isolated browser persona session. |
| Email smoke | NOT RUN | No safe live mailbox/provider confirmed. |
| SMTP failure | PASS | Assignment and in-app notice survived SMTP refusal. |
| AI smoke | NOT RUN | No real test provider configured. |
| AI authorization | NOT RUN | No live provider/persona probe. |
| Import smoke | CONDITION | Parser/manager/skill checks pass; assignment cases open. |
| CSV security | PASS | Four formula markers neutralized. |
| Deployment rate limiting | CONDITION | Process-local only; instance count unknown. |

## Final Recommendation

Do not promote this tree as a verified release candidate yet. Preserve the disposable database evidence, complete the remaining external/UX gates, and rerun the normal build on the deployment toolchain. The release race fix and self-hosted font change are validated by the passing final baseline and relevant real-DB repro, but they do not close the unrun gates.

XONE V1 RELEASE CANDIDATE NOT READY
