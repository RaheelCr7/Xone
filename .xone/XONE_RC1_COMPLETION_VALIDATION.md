# XOne V1 RC1 Completion Validation

## Overall Result

**NOT READY for promotion.** Local integrity, regression, import, session, root-policy, rejected-resubmission race, and the LA-01 allocation-reconfirmation browser path passed. Required live SMTP and real AI-provider validation could not run: the owner has no safe test mailbox or provider. The normal production build still fails on this host and has not run in the intended CI/deployment toolchain. Several requested persona workflows remain unexecuted. These are release gates, not inferred passes.

## Candidate Revision

- Branch `main`; HEAD `dc2a7080c091d6972ef35abf9329afa54e526e0a`. The worktree is dirty; it had 259 porcelain entries at the preceding RC1 snapshot, 293 before the completion manifest/report, and 295 after both artifacts were written. HEAD alone does not identify the candidate.
- Original [RC1 manifest](RC1_CANDIDATE_SHA256.txt): 258 entries; no files missing. Exactly three entries differ now: `.gitignore` (expected local migration/PII ignore update) and `src/app/admin/projects/[projectId]/{actions,page}.tsx` (targeted LA-01 fix). No unexplained hash drift was found among the original entries.
- [Completion manifest](RC1_COMPLETION_CANDIDATE_SHA256.txt): 291 existing modified/untracked files, excluding this self-referential manifest and this report; manifest SHA-256 `46a7aa4b88076cee8d1a4e00adc87ab9d8bdffcd25a038cd3443d295b1ef2675`. The 33 paths added since the original manifest are the earlier main-allocation migration materials and RC1 report plus this completion's synthetic evidence JSON. They are expected prior-task/RC-completion changes, not unexplained source drift. Private credential/backup files are ignored and omitted. The report and manifest themselves add two further untracked entries; the tree is not immutable.
- Node `v22.15.0`; npm `10.9.2`; Prisma and Prisma Client `7.9.1`. Active local DB name `kpi_scorecard`; this validation used only disposable `xone_verify_main_allocation_preflight`. No active/production DB was reset or altered by this completion.
- No release commit or tag was created because mandatory gates did not pass and the broad pre-existing dirty worktree must not be absorbed into an RC artifact.

## Baseline Gates

Final rerun after LA-01: application TypeScript `npx tsc --noEmit --incremental false` **PASS**; test TypeScript **PASS**; Prisma validate **PASS**; ESLint **PASS** with zero reported errors/warnings; Vitest **PASS**, 41 files/362 tests; webpack production build **PASS**, 42 static pages. No regression in these gates.

## RC Environment

- App URL during smoke: `http://127.0.0.1:3002`, production `next start` after `next build --webpack`, one process. The isolated server was stopped after testing. The separate local app on port 3001 was not used.
- DB: disposable local MySQL `xone_verify_main_allocation_preflight`, synthetic users/projects/assignments. SMTP variables were disabled in this server; AI was disabled. No external delivery/provider calls were attempted.
- Six distinct browser personas: Employee `demo_a1194` (reports to Team Lead); Team Lead `demo_a1166` (synthetic team/direct report); Resource Manager `demo_a1144`; Performance Manager `demo_a1139`; Management `demo_a1042`; Super Admin `demo_admin`. A separate delegated operator `demo_a1204` exercised root-policy negatives. Passwords were kept in ignored private files, not this report. Chromium version `151.0.7922.34`.
- [Persona route evidence](rc1-browser-route-results.json), [performance setup](rc1-review-setup-results.json), [team lead flow](rc1-teamlead-flow-results.json), [LA-01 flow](rc1-la01-browser-results.json). The route harness used DOM-content readiness and did not substitute for functional workflow completion.

| Persona | Login | Core flow | Authorization | Logout | Result |
| --- | --- | --- | --- | --- | --- |
| Employee | PASS | PARTIAL | PASS for sampled boundaries | PASS | PARTIAL |
| Team Lead | PASS | PARTIAL | PASS for sampled team boundary | PASS | PARTIAL |
| Resource Manager | PASS | PARTIAL; LA-01 PASS | PASS for sampled admin boundary | PASS | PARTIAL |
| Performance Manager | PASS | PARTIAL | PASS for sampled admin boundary | PASS | PARTIAL |
| Management | PASS | PARTIAL | PASS for sampled admin boundary | PASS | PARTIAL |
| Super Admin | PASS | PARTIAL | Root negative PASS via delegated operator | PASS | PARTIAL |

## Employee Browser Smoke

`/me` (expected own dashboard, actual “My scorecard”), `/performance/360/51` (own performance, actual own name), `/resources/51` (own assignments, actual own name), and `/attention` (actual Attention Centre) opened in a real session. `/admin/users` and `/analytics` redirected to `/me`; `/resources` denied access. `/performance/360/68` returned an “Unknown” public projection with no other employee name or private score. Login/logout passed. Distinct weekly, monthly, quarterly, and annual history navigation/content were **NOT RUN**; AI was disabled, so Ask XOne is **NOT APPLICABLE in this isolated server**, but the required live AI gate remains open.

## Team Lead Browser Smoke

`/team/360`, `/team`, `/team/51`, `/resources/requests`, `/resources/requests/new`, and `/attention` opened with the intended team fixture. A real browser submitted a direct-report review, and synthetic Resource Request `#1` was created. A first link-selection harness clicked the `/new` link and falsely recorded detail navigation failure; a subsequent direct browser navigation to `/resources/requests/1` rendered “Resource Request #1”. `/team/68` and `/admin/users` were denied. Return/reject interaction, browser resubmission, and candidate/proposal workflow remain **NOT RUN**; the distinct resubmission concurrency case passed below.

## Resource Manager Browser Smoke

`/resources`, `/admin/projects`, `/resources/bench`, `/admin/resource-demand`, `/resources/requests`, `/admin/skills`, `/admin/resource-forecast`, and `/resources/upcoming-releases` rendered their expected pages. `/admin/users` was denied. The actual assignment edit/overallocating preview, confirmation, and worsened-capacity reconfirmation passed (LA-01 below). Future-assignment, candidate allocation, schedule/change/cancel release interactions were **NOT RUN in this completion**; prior service/DB release checks are recorded in [RC1 validation](XONE_RC1_VALIDATION.md), not substituted for this browser gate.

## Performance Manager Browser Smoke

`/analytics`, `/performance/calibration`, `/approvals`, and permitted employee `/performance/360/51` opened; `/admin/users` and project administration were denied. Through browser forms, the persona added a synthetic KPI, set role weights to 100%, created and activated a template, and created WEEKLY, MONTHLY, QUARTERLY, and ANNUAL periods. Disposable DB inspection confirmed the weekly period reached SCORING and nonweekly periods existed as UPCOMING. New-version creation, retirement, nonweekly review navigation, historical label/snapshot rendering, and actual approval/calibration mutation were **NOT RUN**. The setup harness's “advance” step was recorded as ATTEMPTED, not a browser PASS.

## Management Browser Smoke

`/admin/management-360`, `/analytics/workforce-performance`, `/analytics`, `/attention`, and `/resources` opened with management capabilities; `/admin/users` was denied. Cross-module values were not reconciled against DB and optional-module failure behavior was **NOT RUN**. Ask XOne was unavailable because the isolated server had no provider.

## Super Admin Browser Smoke

`/admin/users`, `/admin/departments`, `/admin/roles`, `/admin/admin-roles`, `/admin/settings`, and `/admin/management-360` opened. Real admin password reset/session behavior passed below. Suspend/reactivate/capability-edit positive workflows were **NOT RUN**. Delegated attempts against root were tested separately.

## Rejected Review Resubmission Race

**PASS** on disposable MySQL: a rejected review at revision 2 raced resubmission against approval. Resubmission fulfilled; stale approval redirected. The one score ended PENDING at revision 3 with one pending approval step, five score items, and preserved rejected-history snapshot. [Evidence](rc1-resubmission-race-results.json).

## Root Lifecycle HTTP Validation

**PASS** for the tested root policy. Delegated operator browser/HTTP server-action attempts to suspend, unsuspend, deactivate, reactivate, reset the root password, revoke root, and grant root were all denied; root DB state was unchanged after each. [Evidence](rc1-root-lifecycle-results.json).

## Password Reset / Session Validation

**PASS for session invalidation and authentication behavior.** An old employee session was established, Super Admin used the real password-reset action, the old session was redirected to login, the old password was rejected, and the new password worked. The harness labeled the action redirect itself CONDITION because it sampled `/admin/users` before observing its success query parameter; the subsequent auth results establish that the reset committed. [Evidence](rc1-password-session-results.json).

## Live SMTP

**NOT RUN; release blocker.** The owner confirmed no safe test mailbox is available. Provider, recipient domain, eight-event delivery matrix, recipient/subject/link, duplicate delivery, and in-app-versus-email reconciliation remain unverified. The isolated app had SMTP disabled; no existing recipient was used.

## SMTP Failure

Prior RC1 controlled-failure isolation **PASS** remains applicable; SMTP configuration was not materially changed in this completion. No repeat failure test was required. See [RC1 validation](XONE_RC1_VALIDATION.md).

## AI Provider

**NOT RUN; release blocker.** The owner confirmed no real test provider is available. Provider/model/endpoint/timeout and the six data-grounded queries cannot be verified. The isolated server had AI disabled; unit tests do not close this gate.

## AI Authorization

**NOT RUN against a real provider and employee session; release blocker.** Other-employee performance, organization allocation, management analytics, and root/admin information requests were not issued. Existing scope tests are not presented as live evidence.

## AI Zero / Unavailable / Failure Behavior

**NOT RUN at integration level; release blocker.** Zero-score preservation, authorized dependency unavailable/partial state, provider timeout/error bound, useful UI failure, and secret/stack suppression still require a real provider test environment.

## Assignment Import Duplicate

**PASS** in disposable MySQL. Initial import inserted one 60% DIB assignment; identical second import returned `duplicates=1`, `imported=0`; only one assignment existed afterward. [Evidence](rc1-assignment-import-results.json).

## Assignment Import Capacity Conflict

**PASS**. Importing a simultaneous 50% WIFAK assignment returned one row-level error, “Overallocation requires explicit confirmation (110%).”; `imported=0` and no second assignment was written. No implicit confirmation occurred. [Evidence](rc1-assignment-import-results.json).

## Normal Production Build

`npm run build` **FAIL on this macOS validation host** after final changes. Turbopack reported `src/app/globals.css` → PostCSS loader → “creating new process” → “binding to a port” → `Operation not permitted (os error 1)`. This reproduces the prior host/process-sandbox failure; webpack build passes. Application CSS defect is not established by this evidence. The intended CI/deployment toolchain was not available to this task, so its normal build is **NOT RUN**. Webpack has not been explicitly selected or verified as the production build command in CI; no silent substitution is claimed.

## Deployment Topology

The owner declared **SINGLE INSTANCE** for initial V1 deployment. This is the deployment assumption under which local throttling is accepted. Multi-instance rollout needs a shared limiter and separate verification.

## Rate Limiting

Login and AI throttling are process-local. This is accepted for the declared single-instance topology. No multi-process behavior was validated.

## LA-01 Decision

**FIX BEFORE PROMOTION — targeted fix implemented and browser-verified.** The edit action existed but was not reachable through assignment rows, and an overallocating edit could return a confirmation token without a usable UI. `src/app/admin/projects/[projectId]/page.tsx` now exposes the edit form and confirmation/reconfirmation card; the action verifies project ownership, actor/assignment/token binding, reuses signed intent, and redirects to a new token when capacity worsens. The form cap now matches the service's 1–100% per-assignment rule; an initial invalid 110% single-assignment browser probe exposed that mismatch and was corrected before the passing test.

Actual Resource Manager browser sequence: a 60% DIB assignment plus 30% WIFAK capacity was edited to 80%; the UI showed 110% total and made no write. A concurrent 10% ARTEA assignment was added to the disposable DB. Submitting the old confirmation displayed “Allocation changed; reconfirm” at 120% and still made no edit. Fresh confirmation saved exactly one DIB 80% edit; final allocations were DIB 80%, WIFAK 30%, ARTEA 10%. [Evidence](rc1-la01-browser-results.json). All final local regression gates passed except the normal-build host restriction.

## LA-02 Decision

**Option A, accepted V1 condition:** the owner confirmed assignment notes are non-confidential. The signed confirmation intent may place notes/business input in a URL-visible token; no HMAC/actor/input binding was weakened. This decision must be revisited before confidential notes are allowed.

## New Defects

LA-01 was the only product issue found and changed in this completion. The first Team Lead request-detail harness failure was a selector mistake, corrected by direct detail navigation. No unresolved core DB/integrity defect was found here. The normal-build host restriction and missing external test services remain release-validation blockers rather than newly proven application defects.

## Final Quality Gates

| Gate | Result |
| --- | --- |
| App/test TypeScript, Prisma, lint | PASS |
| Vitest | PASS, 362 tests |
| Webpack build | PASS, 42 static pages |
| Normal build on validation host | FAIL, Turbopack port permission |
| Normal build in intended CI | NOT RUN |
| Six-persona complete browser matrix | PARTIAL |
| Resubmission race, root negative, password session, import | PASS for tested cases |
| Live SMTP | NOT RUN |
| Real AI provider | NOT RUN |
| Single-instance topology/LA-02 decision | RECORDED |

## RC Commit

**NOT CREATED.** Mandatory gates are open; the candidate worktree remains dirty with substantial pre-existing migration and application changes.

## RC Tag

**NOT CREATED.** Tagging is prohibited until the mandatory gates pass and a reviewable RC revision exists.

## Remaining Conditions

Provide a safe mailbox and run the eight-event live SMTP matrix; configure a real AI test provider and run data-grounding, authorization, zero, unavailable, and failure cases; finish the unexecuted persona workflows; pass a normal production build in the intended CI/deployment environment or explicitly select and verify webpack there. Re-run relevant gates after any subsequent source/configuration change. Maintain the declared single-instance and non-confidential-notes assumptions.

## Final Recommendation

Do not promote, commit as RC, or tag this tree. The completed local checks establish that the targeted LA-01 fix works and the previously passed integrity gates have not regressed, but the missing mandatory external, browser, and intended-build evidence prevents release verification.

XONE V1 RELEASE CANDIDATE NOT READY
