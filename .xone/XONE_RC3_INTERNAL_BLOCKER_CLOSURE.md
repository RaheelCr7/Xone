# XOne V1 RC3 Internal Blocker Closure

## Overall Result

The two targeted internal blockers passed: the Team Lead completed a scoped candidate proposal in a real browser, and login/AI throttling now uses a shared MySQL counter tested across two independent processes. This is an internal-gate result, not V1 release approval. Live SMTP and a real AI provider remain unavailable.

## Candidate Revision

- Branch `main`; HEAD `dc2a7080c091d6972ef35abf9329afa54e526e0a`. The existing working tree remains dirty and uncommitted; it is not an immutable release artifact. `git status --porcelain -uall` lists 317 entries after RC3 versus 307 at RC3 intake.
- RC2 candidate baseline: [291-path SHA-256 manifest](RC2_CANDIDATE_SHA256.txt), manifest digest `a916b327c5bd855aa68468013bf539481b9d1aa855c4ff2e7b97fd0a1af3939b`. This was captured from the RC2 tree at RC3 intake; RC2 did not provide a separate preexisting manifest. All 291 paths still exist. Exactly 17 manifest paths changed, all **EXPECTED** RC3 source, schema, or test changes: `prisma/schema.prisma`, `src/app/admin/resource-demand/[requestId]/page.tsx`, `src/app/login/actions.ts`, `src/app/resources/requests/[requestId]/page.tsx`, `src/app/resources/requests/actions.ts`, `src/lib/adminNav.ts`, `src/lib/ai/__tests__/aiSecurity.test.ts`, `src/lib/ai/__tests__/crossModuleAI.test.ts`, `src/lib/ai/rateLimit.ts`, `src/lib/ai/toolRegistry.ts`, `src/lib/finalBlockerAccess.test.ts`, `src/lib/loginThrottle.ts`, `src/lib/p3Hardening.test.ts`, `src/lib/p3cNotificationEvents.test.ts`, `src/lib/requestVisibility.ts`, `src/lib/resourceCandidates.ts`, and `src/lib/resourceRequests.ts`. The new migration, shared limiter, proposal-scope test, and two-process verification scripts are also **EXPECTED**. New `rc3-*.json` files and this report are **TEST ARTIFACTS**. **UNEXPECTED** application-source drift: none.
- Unique staged Production-target deployment: [dpl_E8cpNDBuATPwcxBWU6uYnZjKugAh](https://vercel.com/team-x-28eb/kpi-scorecard/E8cpNDBuATPwcxBWU6uYnZjKugAh), `https://kpi-scorecard-hd88j9naj-team-x-28eb.vercel.app`. All three live XOne aliases still point to `kpi-scorecard-4nxewruvd-team-x-28eb.vercel.app`.

## Baseline

Before the RC3 edits, application and test TypeScript, Prisma validation, lint, 362 tests, and the webpack build passed. The pre-edit RC2 manifest comparison found no unexplained source drift. The RC2 report supplied the five already-passing personas and identified only the Team Lead proposal and process-local throttling as internally solvable blockers for this phase.

## Team Lead Policy

A Team Lead may create and view requests for a team they currently lead and propose a candidate for such a request. Proposal does not confer global demand access, allocation, over-allocation override, or Resource Manager controls. Resource Managers retain their global request authority.

## Team Lead Capability

The disposable RC1 Team Lead role was granted only `canProposeCandidates` in addition to its existing `canCreateRequest`. Its checked final flags were `canCreateRequest=true`, `canProposeCandidates=true`, `canViewAllRequests=false`, and `canManageRequests=false`. Authorization uses capabilities rather than a role-name comparison. The global admin demand link no longer appears merely because the actor can propose.

## Team Lead Scope

`canProposeToRequest` requires an active, unsuspended actor, a nonterminal request, `canProposeCandidates`, and the request's **current** `projectTeam.teamLeadUserId` matching the actor. `canManageRequests` independently retains global proposal access. The decision does not depend solely on who created the request. The request detail, proposal action, admin detail, and read-only AI candidate lookup use this scope. The proposal service rechecks request state/headcount and candidate activity, role, duplicate, date, and capacity rules; request state and headcount are checked under a row lock before candidate creation. Capability, unrelated-team, Employee, inactive/suspended, terminal, and Resource Manager cases have behavior tests in [requestProposalScope.test.ts](../src/lib/requestProposalScope.test.ts).

## Team Lead Browser Proposal

PASS in Chromium against the disposable `xone_verify_main_allocation_preflight` database. Team Lead 49 logged in, created Request #3 for their team, opened `/resources/requests/3`, saw the permitted candidate selector, and proposed candidate #2 for user 116. The proposal appeared as `PROPOSED`; the request remained `REQUESTED` and no Assignment was created. [Browser/DB evidence](rc3-teamlead-browser-results.json).

## Resource Manager Follow-up Allocation

PASS. Resource Manager 68 opened the Team Lead request, saw the proposal, started review, and allocated the candidate through the existing control. Disposable DB reconciliation found Assignment #80 for user 116 and Request #3 `FULFILLED`, with one assignment for the one-person headcount. The existing allocation service still performs candidate-state, headcount, interval-capacity, staleness, over-allocation, transactional assignment, audit, and fulfillment checks. [Browser/DB evidence](rc3-teamlead-browser-results.json).

## Team Lead Negative Scope Test

PASS. Team Lead 49 could not open unrelated Team Lead Request #2; a forged proposal form with its request ID was rejected without a candidate write. A later browser check also denied the global demand page, unrelated admin demand detail, and unrelated own-request detail, while keeping their own proposal state visible and Resource Manager global detail accessible. The Team Lead had no allocation control on their request. [Negative browser evidence](rc3-final-scope-browser-results.json).

## Six-Persona Matrix

| Persona | RC3 result | Basis |
| --- | --- | --- |
| Employee | PASS | RC2 browser gate; no RC3 change to Employee workflow. |
| Team Lead | PASS | RC3 real browser proposal, negative scope, and DB reconciliation. |
| Resource Manager | PASS | RC3 browser review/allocation and DB reconciliation. |
| Performance Manager | PASS | RC2 browser gate; no RC3 change to this workflow. |
| Management | PASS | RC2 browser gate; no RC3 change to this workflow. |
| Super Admin | PASS | RC2 browser gate and RC3 granular capability grant in browser. |

## Shared Rate-Limit Architecture

MySQL is the shared authoritative store; no new external service was introduced. The new `RateLimitBucket` has composite primary key `(scope, keyHash)`, `count`, `expiresAt`, timestamps, and an expiry index. `keyHash` is SHA-256 of scope plus the logical key; no raw username, password, or AI prompt is stored in the bucket. The implementation lives in [sharedRateLimit.ts](../src/lib/sharedRateLimit.ts), with [the Prisma migration](../prisma/migrations/20260925160000_shared_rate_limit_buckets/migration.sql).

## Login Limiter

The existing normalized username/network key policy and five-attempt, 15-minute throttle remain. A sixth attempt is denied with a retry interval; successful authentication clears the shared bucket. The real login browser action proved three accumulated failures were cleared by valid login, and five failed attempts were followed by a throttled sixth; the database held only a SHA-256 key. [Login evidence](rc3-login-browser-results.json).

## AI Limiter

The existing per-actor limit remains 10 requests per 60 seconds. The AI route still performs its capability check before calling the shared limiter and expensive AI path. No real AI-provider call was counted as validation in RC3.

## Atomicity

An `INSERT IGNORE` creates the unique bucket if absent, followed by `SELECT ... FOR UPDATE` and an update in one MySQL transaction. Deadlock retries are bounded; database failures propagate rather than silently permitting requests. The two-process concurrent test produced exactly 10 accepted and 10 denied AI decisions, with the database count exactly 10.

## Expiry

An expired bucket resets to count zero and a new expiry inside the same locked transaction. The two-process test reached its limit, denied another call, then accepted the first call after the window and verified reset behavior. The expiry index permits later bounded cleanup; no worker is required for correctness.

## Cross-Instance Tests

PASS with two persistent Node processes and independent Prisma connections against the same disposable MySQL database. Process A recorded three login attempts, B recorded two, and both denied the next attempt; B cleared the bucket and A accepted again. Twenty simultaneous calls split across both processes gave 10 accepts/10 denies. [Executable test](../scripts/verify-shared-rate-limit.cjs), [recorded results](rc3-shared-limiter-results.json).

## Migration Verification

PASS without `db push` or Production DB mutation. The guarded migration script applied all 26 migrations to a fresh disposable `xone_verify_rc3_fresh_20260925` database and applied the new migration to existing disposable `xone_verify_main_allocation_preflight`. Information schema confirmed the `(scope,keyHash)` primary key and `expiresAt` index on both. Production migration is still required before this build may handle login/AI requests on a live alias.

## Local Regression

Final run: application TypeScript PASS; test TypeScript PASS; `npx prisma validate` PASS; ESLint PASS without warnings; Vitest 42 files / 366 tests PASS; `npm run build -- --webpack` PASS with 42 generated pages. All checks ran after the final scope change.

## Vercel Build

PASS on the unique staged Production-target deployment. Vercel ran explicit `npm ci` (558 packages installed), Prisma Client generation, and normal `npm run build` using Next.js 16.3.0 Turbopack. Compile, TypeScript, 42-page generation, deployment output, and `READY` status passed. The install log reported 14 dependency advisories, also present in RC2; this narrow RC3 did not re-audit or change unrelated dependencies. No alias was promoted.

## Vercel Runtime Smoke

PASS for a read-only staged `/login` GET: HTTP 200 and the actual “Log in” form, with no server error. That page calls `prisma.user.count()`, so this also exercised staged runtime database connectivity. It does **not** exercise the new `RateLimitBucket` on Production; applying and verifying the migration remains a pre-promotion condition. No Production data was mutated.

## Security Review

The new proposal capability is row-scoped, excludes inactive/suspended actors and terminal requests, grants no global visibility or allocation, and rejects a forged unrelated request. The shared limiter uses a database lock and unique key, hashes identifiers, persists no passwords or AI prompts, resets expired windows, and fails closed on database errors. Existing Resource Manager-only reject/allocate actions remain gated by `canManageRequests`.

## Live SMTP Status

`BLOCKED_EXTERNAL — SAFE TEST MAILBOX REQUIRED`. The owner reported no safe test mailbox. RC3 sent no live SMTP validation message and does not claim this release gate passed.

## Real AI Status

`BLOCKED_EXTERNAL — REAL PROVIDER REQUIRED`. The owner reported no real test provider. RC3 exercised the AI throttle locally but did not substitute a mock for live provider, grounding, authorization, or failure-path validation.

## Remaining Conditions

Before release: provide a safe SMTP test mailbox and real AI test provider, then complete their RC2 external matrices; apply and verify the rate-limit migration on the intended Production database before live traffic reaches this build; keep the accepted non-confidential assignment-notes policy. The working tree is still uncommitted, so capture an immutable reviewed candidate before a release tag. The staged URL is not a promoted live deployment.

## Final Recommendation

Keep the new build staged and the existing live aliases unchanged. Do not create `xone-v1-rc1` or claim V1 release readiness while the two mandatory external gates remain blocked. The internal Team Lead and distributed-rate-limit blockers are closed with browser, database, concurrency, migration, local-regression, and staged-build evidence.

XONE V1 INTERNAL RC GATES VERIFIED — EXTERNAL VALIDATION PENDING
