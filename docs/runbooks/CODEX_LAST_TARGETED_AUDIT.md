# XOne — Last Targeted Independent Audit

## Verdict

**XONE V1 MATURE WITH CONDITIONS** for the two targeted integrity blockers on the current local working tree. RA-01 and RA-02 are verified fixed in code and mocked command behavior. No new Critical, High, or material Medium integrity/security blocker was demonstrated. This is not a deployment or migration sign-off.

The audit was requested as independent, but the same agent implemented the latest RA-01/RA-02 remediation. I cannot claim personal independence. I treated the implementation report as a claim and checked source, tests, a separate token probe, and fresh gates. The tree is extensively modified and untracked, so this verdict applies to this local tree only.

## Executive Summary

RA-01 no longer uses an ISO-week projection as ownership proof for a nullable-period score. Runtime adoption requires the old stored label to match the requested WEEKLY period and exactly one WEEKLY period to have that label, matching the migration's fail-closed backfill rule. Ambiguous old reviews stay unlinked and a new review is keyed by the requested period ID.

RA-02 requires a short-lived HMAC token bound to actor, operation, subject, input, and approved maximum. Both direct create and update reject a transactional maximum above that ceiling and return a new confirmation preview. Noninteractive paths do not receive an implicit ceiling. Two low-severity observations about the dormant edit action and URL-carried business data are recorded below.

## Quality Gates

| Fresh gate | Result |
| --- | --- |
| `npx tsc --noEmit --incremental false` | PASS, exit 0 after builds completed |
| `npx tsc -p tsconfig.test.json --noEmit` | PASS, exit 0 |
| `npx prisma validate` | PASS, schema valid |
| `npm run lint` | PASS, exit 0; no errors or warnings |
| `npm test` | PASS, 41 files and 362 tests; no failures or skips reported |

An initial concurrent TypeScript run failed with TS6053 missing `.next/types` files while the build was replacing generated files. The exact application TypeScript command passed when rerun after the builds. This was a gate scheduling artifact, not a source diagnostic.

## Build

`npm run build` **FAILED**, exit 1. Classification: **EXTERNAL / ENVIRONMENT FAILURE**. Turbopack reported only failed requests for Geist and Geist Mono from `fonts.googleapis.com`; it did not report an application compilation error. `npm run build -- --webpack` **PASSED**, including compilation, TypeScript, and 42/42 static-page work units. The successful webpack build does not make the ordinary build successful.

## RA-01 Legacy Review Adoption

**RA-01: VERIFIED FIXED in code.** `submitWeeklyScore` first reads by `(targetUserId, reviewPeriodId)`. Only when that record is absent does `resolveLegacyScoreForReviewPeriod` consider nullable-period history. It returns `UNAMBIGUOUS_MATCH`, `NO_MATCH`, or `AMBIGUOUS`; only the first can be adopted. It requires a WEEKLY period, an unlinked row whose stored `isoWeek` equals that period's label, exactly one such row, and exactly one WEEKLY ReviewPeriod with that label. No `targetUserId + isoWeekOf(startDate)` adoption path remains. The count and write run in a serializable transaction.

The migration's `GROUP BY label HAVING COUNT(*) = 1` weekly backfill follows the same unique-label policy. A unique REJECTED legacy row can be adopted and gains the correct `reviewPeriodId`; the existing rejected row is snapshotted before replacement. The command test verifies the adoption update and a separate revision test verifies the previous template, organization, scorer, evidence, and approval data in the snapshot. Actual MySQL backfill was not run.

## RA-01 PENDING Case

With two weekly periods sharing the legacy label, the mocked command test returns a count of two. Submission for the second period creates a new period-ID score, does not update the PENDING legacy row, and is not falsely blocked by it. Source control flow agrees with the test.

## RA-01 APPROVED Case

The same ambiguous setup with an APPROVED legacy row creates a new period-ID score. The old row remains unlinked and is not mistaken for an approved review of the requested period. The command test checks no legacy update.

## RA-01 REJECTED Case

The ambiguous REJECTED case creates a new period-ID score and makes no legacy update, revision, or reassignment. The test compares the old object before and after and checks the create call. This closes the specific cross-period overwrite found in the prior audit, subject to live database verification.

## Review Identity Regression

Same-week, different-label submission queries the requested label, not the shared ISO week. Two periods with the same label and distinct IDs produce distinct new scores when the legacy label is ambiguous. Schema uniqueness is `(targetUserId, reviewPeriodId)`; the old week index is nonunique. Submission, rendering, and ordering tests cover WEEKLY, MONTHLY, QUARTERLY, and ANNUAL labels. `scorePeriodLabel` returns the related period label without passing it to weekly-only parsing; legacy rows retain their stored week label. Approval and return use that display helper, and their notification calls remain isolated after a committed decision. Approved/PENDING reviews remain non-overwritable; rejected resubmission retains a revision snapshot.

## RA-02 Confirmation Token

**RA-02: VERIFIED FIXED for direct create and update integrity.** `allocationConfirmation.ts` HMAC-signs the payload with a key derived from server-side `SESSION_SECRET`, verifies the signature with a constant-time comparison, validates its shape, and rejects it after ten minutes. The signed payload contains operation kind, actor ID, project or assignment ID, canonical assignment input, approved maximum, and expiry. It contains no session secret. Create input includes project, team, user, role, allocation, start date, and notes; update input includes assignment ID, changes, and the current `updatedAt`. The update transaction also rechecks `updatedAt` and status before writing.

An independent read-only probe accepted a valid 120% token and rejected a changed actor, subject, input, tampered signature, and expired token. Source comparison binds all input fields, so changed project, allocation, dates, team, or role cannot reuse a token. The create action reconstructs its confirmation intent from the verified signed payload; neither a bare `confirmed=true` flag nor an unsigned query-string maximum authorizes the write.

## RA-02 Stable Confirmation

For preview 120%, approved 120%, transactional 120%, behavioral tests show exactly one create or update write. Both paths recalculate interval capacity inside a serializable transaction and compare the resulting maximum with the approved ceiling.

## RA-02 Improved Confirmation

For preview 120%, approved 120%, transactional 110%, the create and update tests succeed with one write each. A lower actual maximum remains within the approved risk.

## RA-02 Worsened Confirmation

For preview 120%, approved 120%, transactional 150%, create and update tests show no assignment write and a result with `ALLOCATION_CHANGED_RECONFIRM`, the new 150% maximum, and a fresh token. Source also returns conflict assignment IDs and interval boundaries. If an overload appears only inside the transaction without a valid ceiling, both direct paths reject before mutation.

## RA-02 Update Path

`updateAssignmentWithConfirmation` validates the token against actor, assignment ID, exact change set, and pre-confirmation `updatedAt`, then checks the latest assignment version and capacity in its transaction. A changed assignment fails closed; a worsened capacity requires reconfirmation. The service-level update tests exercise stable, improved, worsened, and unconfirmed transactional-overload cases. The existing `editAssignmentAction` does not expose its returned token to a confirmation form; this is recorded as a low-severity functional limitation, not an unsafe allocation authorization.

## Candidate / Import / Bulk Regression

Candidate allocation still checks persisted `overallocationConfirmed` and `confirmedMaxAllocation` against capacity inside the allocation transaction, with headcount and candidate-state guards. Assignment import and bulk assignment call `createAssignment` without an approved ceiling, so their interval conflicts are rejected rather than silently confirmed. Command tests cover stale candidate capacity, later import/bulk conflicts, and bulk transfer where an unrelated assignment begins later inside the target interval. The transfer test observes zero target writes and a 150% failure.

## Security Regression Review

The direct project actions require the relevant capability before use; the create confirmation checks the token actor and project against the authenticated user and request. The token is HMAC-protected and actor-bound, and the allocation audit logs approved/actual percentages rather than the token. Focused source searches found no new root-lifecycle or review-authorization bypass from these changes. The review submission and assignment paths retain their validation of status, user activity, dates, project/team relationship, and interval capacity. Migration SQL and disposable-database guard tooling were inspected, not executed.

The create confirmation token is placed in a URL and its base64 payload includes assignment business input, potentially including free-text notes. It contains no secret and is usable only by the same actor for ten minutes, but those business fields may appear in browser history or URL logs. This is a low-severity privacy caution; confidential notes should not be put through this URL flow without an opaque-token or server-side intent design.

## Test Evidence

The new `finalBlockerWorkflow.test.ts` cases invoke `submitWeeklyScore` with mocked Prisma commands for unique adoption, ambiguous PENDING/APPROVED/REJECTED, same-label distinct IDs, different-label same week, and revision snapshots. `finalTwoBlockers.test.ts` invokes the real create/update services around mocked database calls for stable, improved, worsened, no-token, wrong-actor/input, create action round trip, and later bulk-transfer overlap. Earlier behavioral tests cover rendering, notifications, candidate/import/bulk paths, and guards. These are executable behavior tests, but their database calls are mocked; they are not MySQL concurrency or migration proof.

## New Findings

**LA-01 — LOW — Edit confirmation is not surfaced by the action.** `editAssignmentAction` discards the service's token/confirmation details and redirects with an error. No page form currently references that action. Consequently an overallocating edit cannot complete through this UI, although the service safely refuses unconfirmed writes. This is a functional gap, not a path to exceed an approved maximum.

**LA-02 — LOW — Signed create intent appears in the URL.** The token is not logged to the application's audit trail, but its decodable business payload can include notes and may persist in URL histories or infrastructure logs. No credential is exposed. This is a privacy caution, not a demonstrated authorization bypass.

## Remaining Code Risks

No Critical, High, or material Medium code blocker was demonstrated in this targeted review. LA-01 and LA-02 should be addressed in routine product hardening. The exported lower-level `createAssignment` accepts a numeric ceiling without itself checking a signature; current production callers supply that ceiling only through the verified wrapper, while import/bulk omit it. This invariant should remain explicit when adding callers. The tests do not simulate real concurrent MySQL transactions or every token-field mutation individually.

## External Conditions

**DATABASE MIGRATION VERIFICATION OUTSTANDING.** Fresh and upgrade migrations, legacy backfill, nullable uniqueness/FK behavior, and real MySQL transaction/concurrency races need a genuinely disposable database. No migration or destructive seed was run. Distributed login/AI throttling remains required before multi-instance deployment. The ordinary build needs Google Fonts network access or locally packaged fonts. Browser persona journeys, provider responses, and email delivery/failure still need environment smoke tests. A reviewer who did not implement the remediation should independently confirm this local-tree conclusion before release.

## Final Recommendation

Treat the targeted RA-01 and RA-02 code blockers as closed and advance the current tree to conditional release-readiness review. Keep the database, concurrency, standard-build, distributed-throttling, and smoke-test conditions explicit; resolve LA-01/LA-02 in routine hardening. Do not treat this report as a personally independent audit or a production sign-off.

XONE V1 MATURE WITH CONDITIONS
