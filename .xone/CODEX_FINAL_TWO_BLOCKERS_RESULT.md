# XOne — Final Two Blockers

## Overall Status

**COMPLETE for RA-01 and RA-02 code remediation.** The fixes and focused behavioral tests pass on the current local working tree. This is an implementation result, not a maturity verdict or a personally independent audit. No application migration or destructive seed was run.

## RA-01

**FIXED in code.** `submitWeeklyScore` no longer adopts a nullable-period score by `(targetUserId, isoWeekOf(period.startDate))`. It calls one explicit `resolveLegacyScoreForReviewPeriod` function and uses a legacy row only after an unambiguous match.

## Legacy Adoption Policy

The resolver returns `UNAMBIGUOUS_MATCH`, `NO_MATCH`, or `AMBIGUOUS`. It considers only WEEKLY periods, requires exactly one unlinked score for the target whose stored legacy `isoWeek` equals the period's historical display label, and requires that label to identify exactly one WEEKLY ReviewPeriod. The last rule matches the existing migration's `GROUP BY label HAVING COUNT(*) = 1` backfill policy. Submission now runs that count and score write in a serializable transaction. A nonmatch or ambiguity leaves the legacy row untouched and creates a new score keyed by the requested ReviewPeriod ID. No migration edit was needed.

## PENDING Legacy Case

With two same-week periods sharing the label, a PENDING unlinked legacy score remains unchanged. Submission for the second period creates a separate period-linked score and is not falsely blocked by the pending legacy row. A command-level mocked behavior test exercises this path.

## APPROVED Legacy Case

The same ambiguous APPROVED row remains historical and unmodified. It does not produce an erroneous “already approved” rejection for the second period. A command-level mocked behavior test exercises this path.

## REJECTED Legacy Case

The ambiguous REJECTED row is not revised, overwritten, or assigned the second period ID; the new score is created separately. A behavior test checks the old object, the absence of a legacy update, and the new score's period ID. A separate test confirms that a genuinely unique weekly label permits adoption and revision.

## Same-Week / Same-Label Case

Two distinct ReviewPeriod IDs with the same label and ISO-week projection create two distinct period-linked scores when the legacy match is ambiguous. A different-label period in the same ISO week does not adopt a legacy score merely because of the week projection. The schema's `(targetUserId, reviewPeriodId)` uniqueness remains unchanged. These cases are covered by command-level mocked tests, not a live MySQL migration test. Existing month-history legacy querying remains intact; no legacy row is deleted or hidden by this change.

## RA-02

**FIXED in code for direct create and update.** A boolean confirmation alone no longer authorizes an arbitrary later over-allocation maximum.

## Confirmation Binding

The preview returns a short-lived, HMAC-signed confirmation token containing the approved maximum. It is bound to the actor, operation kind, project or assignment ID, and the precise assignment input; update tokens also bind the assignment's `updatedAt`. The token uses the existing required `SESSION_SECRET`, expires after ten minutes, and is checked server-side. The project assignment form carries the token and reconstructs its original input from that signed payload, preserving team, role, date, and notes across confirmation. It no longer trusts query-string text as the approved maximum. Bulk assignment and import remain noninteractive and do not receive confirmation tokens.

## Transactional Recheck

Direct creation and update still calculate capacity before the transaction and again inside it. An over-allocation is accepted only if the transaction's maximum is at most the signed approved maximum. The central direct-create command now receives an approved numeric ceiling from the verified wrapper; without a ceiling it rejects over-allocation. Candidate fulfillment's existing persisted confirmed-maximum check is unchanged.

## Reconfirmation Behavior

If capacity worsens above the approved ceiling, the operation does not write an assignment. It returns `ALLOCATION_CHANGED_RECONFIRM`, the new maximum, conflict boundaries and assignment IDs, and a fresh signed token for explicit renewed confirmation. Invalid, expired, wrong-actor, or changed-input tokens cannot authorize the write. Tests cover stable 120→120, improved 120→110, worsened 120→150, and unconfirmed transactional overload for **both** create and update. An action-level test checks that the create preview and confirmation round trip carries the signed token and preserves original form details.

## Review Regression

The full suite re-runs WEEKLY, MONTHLY, QUARTERLY, and ANNUAL submission/display behavior, same-label distinct IDs, bounded history rendering, nonweekly approval/return notification text and post-commit isolation, and prior-revision snapshots. The new resolver tests cover unique adoption and ambiguous PENDING/APPROVED/REJECTED cases. No regression was found in the mocked behavior suite.

## Resource Regression

The full suite re-runs future overlap, multiple assignments, same-time release/start, candidate stale-capacity rejection, assignment-import conflict, and bulk-assignment conflict. A new bulk-transfer behavior test verifies rejection when an unrelated 100% assignment starts later inside the proposed target interval. No regression was found in the mocked behavior suite.

## Behavioral Tests Added

`src/lib/finalTwoBlockers.test.ts` adds service and action behavior for signed confirmations and later bulk-transfer overlap. `src/lib/finalBlockerWorkflow.test.ts` adds legacy-adoption cases; one prior capacity-path fixture was given the `updatedAt` value required by the now-bound update preview. Net increase from the prior 345-test baseline: **17 passing tests**, for 362 total.

## Full Tests

`npm test`: **PASS**, 41 files, 362 passed, 0 failed, 0 skipped, exit 0.

## Application TypeScript

`npx tsc --noEmit --incremental false`: **PASS**, exit 0.

## Test TypeScript

`npx tsc -p tsconfig.test.json --noEmit`: **PASS**, exit 0, including after the final test-only addition.

## Prisma

`npx prisma validate`: **PASS**, schema valid, exit 0. The ReviewPeriod identity migration was inspected for policy consistency but not executed or changed.

## ESLint

`npm run lint`: **PASS**, exit 0, 0 errors, 0 warnings.

## Build

`npm run build`: **FAIL**, exit 1, limited to the known external/network failure fetching Geist and Geist Mono from Google Fonts. `npm run build -- --webpack`: **PASS**, compiled successfully, completed TypeScript and 42/42 static-page work units, and listed `/resources/requests/[requestId]`.

## Remaining CODE Blockers

None demonstrated for RA-01 or RA-02 in the targeted local code and behavior checks. This does not resolve unrelated earlier audit caveats or substitute for independent verification. The working tree remains extensively modified and untracked; no commit, deployment, or release sign-off is claimed.

## Remaining EXTERNAL Conditions

**DATABASE MIGRATION VERIFICATION OUTSTANDING.** Fresh/upgrade migration, legacy backfill, uniqueness/FK behavior, and real MySQL transaction/concurrency checks still require a genuinely disposable database. The normal Turbopack build needs Google Fonts network access or locally packaged fonts. Distributed throttling and browser/provider/email smoke tests remain deployment conditions. A personally independent last targeted audit should verify the current tree before any maturity decision.

FINAL TWO BLOCKERS CLOSED — RUN LAST TARGETED AUDIT
