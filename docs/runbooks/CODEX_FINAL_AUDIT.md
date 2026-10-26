# XOne V1 Final Independent Audit

Audit date: 2026-09-23. Scope: the exact local working tree, including its existing modified and untracked files, rather than only Git HEAD. The earlier audit and P0, P0V, P1, P2, P3, P3B, and P3C reports were read as claims and evidence pointers. This is a fresh verification of those claims, although the current auditor participated in earlier remediation work and therefore cannot claim personal independence from it. No application code, tests, configuration, migrations, or other documentation were changed for this audit.

## Final Verdict

**XONE V1 NOT YET MATURE.** The quality gates are materially improved, and the webpack production build passes. However, valid monthly/quarterly/annual review labels can crash score-history rendering and post-commit approval notification, resource allocation checks miss overloads later in a requested interval, and a core Team Lead request flow links to a route that does not exist. These are application defects, not deployment conditions.

## Executive Summary

The original 36 findings are not all closed. The two critical privacy exposures and the primary root-escalation mechanisms have substantial code and behavioral-test remediation. Versioned reviews, authorization-aware analytics, transactional audit writes, durable reminders, bounded composition, lifecycle controls, and failure isolation have also advanced. This report identifies residual defects rather than treating the earlier reports' “no code blockers” conclusion as proof.

The strongest executable evidence is 294 passing tests across 34 files, clean application and test TypeScript, valid Prisma schema, zero ESLint findings, and a successful webpack production build. These tests use mocked database boundaries; no disposable MySQL, live concurrency, migration, browser, or external AI-provider verification was available. Source inspection and controlled pure probes establish the blocking review-label and capacity-interval failures. The standard build fails to fetch Google Fonts in this environment; that failure alone is not classified as an application defect.

## Independent Quality Gates

| Command | Exit | Independent result |
| --- | ---: | --- |
| `npx tsc --noEmit --incremental false` | 0 | Application TypeScript passed without diagnostics. |
| `npx tsc -p tsconfig.test.json --noEmit` | 0 | Test TypeScript passed without diagnostics. |
| `npx prisma validate` | 0 | Prisma schema valid. |
| `npm run lint` | 0 | 0 errors, 0 warnings. |
| `npm test` | 0 | 34 files; 294 passed, 0 failed, 0 skipped reported. |

No quality-gate bypass was found in the build configuration. These are repository checks, not proof of live database behavior.

## Build Verification

`npm run build` exited 1 because Geist and Geist Mono could not be fetched from Google Fonts over the restricted network. It did not produce an application compilation error. The standard build therefore **did not pass**. `npm run build -- --webpack` exited 0: compilation, TypeScript, and 42/42 static-page generation work units completed. “42/42” is build work units, not the count of application routes. No production deployment or browser smoke test was performed.

## Security

Attention and cross-module analytics now apply actor-aware Resource and Performance scope checks; the relevant P0 behavior tests exercise employee, lead, Resource Manager, Performance Manager, Admin, and root cases. AI route/executor capability and row checks were inspected. Root identity is explicit `isSuperAdmin`; role deletion and ordinary admin-role assignment do not confer it. Delegated password reset rejects root targets and increments `sessionVersion`. Session verification rejects stale, suspended, inactive, malformed, and legacy tokens. Login throttling is local-process only, accurately a multi-instance deployment condition.

A new authorization asymmetry remains: `suspendUserAction` restricts a root target, while `unsuspendUserAction` and `reactivateUserAction` require only their delegated management capabilities and do not apply the root-target check. A limited operator could restore a suspended or inactive root account; knowledge of that account's credentials would still be needed to use it. This is FA-02. No new Critical privacy exposure or direct root-grant path was demonstrated. A focused source search found no obvious committed API key, private key, or shared onboarding password; that search is not a comprehensive secret scan.

## Performance / KPI

Production paths now create and select versioned templates, manage effective dates, create ReviewPeriods for weekly, monthly, quarterly, and annual frequencies, and record structured review fields. MANUAL, HYBRID, and SYSTEM are architecture modes; automatic system evidence is not established as a complete V1 workflow. Normal submission guards APPROVED/CLOSED rows; returned resubmission records prior content in revision history. Approval actions use status and revision predicates in transactions.

Generalized periods are not safe end to end. `src/lib/scoring.ts` stores a free-form `ReviewPeriod.label` in `WeeklyScore.isoWeek`, while `src/lib/isoWeek.ts` and `ScoreHistoryList` still parse every value as `YYYY-Wnn`. A controlled probe returned a valid label for `2026-W38` and `RangeError: Invalid time value` for `Monthly review` and `Q3 2026`. The score-history component loads all scores and calls `isoWeekMonthKey` on each, so one such review can break ordinary history pages. Approval/return notification text calls `isoWeekLabel` **after** the decision transaction, so a committed decision can surface as an error and fail to notify. Scores are also uniquely keyed by target plus label rather than ReviewPeriod ID; duplicate labels collide, and lexical `isoWeek` ordering misorders nonweekly periods. FA-01 is a High blocker.

Historical score items and submission snapshots preserve much original review meaning. On rejected resubmission, however, the current template and organizational snapshot can replace the active row's prior template/role/department/manager while revision history does not retain the full prior snapshot. XA-08 remains partial. This was source inspection, not a live historical migration test.

## Resource Management

Candidate allocation now validates request association, replay and headcount in a transaction, and ordinary assignment commands validate users, project/team relationship, dates, percentages, and lifecycle transitions. Team Lead request scope and proposal confirmation have behavioral tests. Management and Team Lead 360 computations no longer use the original fabricated/duplicated allocation paths.

Capacity confirmation checks only the proposed **start instant**, both before and inside the serializable assignment transaction. A controlled allocation-math probe used an existing planned 100% assignment from February 1 to March 1 and a proposed 50% assignment from January 1 to April 1: the proposed start is 50%, but February 1 is 150%. `createAssignment` and `updateAssignmentWithConfirmation` do not inspect the later boundary, so the latter interval can be accepted without overload confirmation. Candidate fulfillment validates command fields but does not recheck capacity at fulfillment time. The service-only bulk assignment path also creates overloads without a user confirmation. XA-10 is still a High integrity blocker.

Pure effective-date probes passed the 0/1/99/100/101% thresholds and the historical RELEASED case: 70% from January 1 through March 31 is effective on February 1 and absent on April 1. Future starts are excluded before their boundary; same-time release/start follows the exclusive-end convention. The bulk-transfer service is atomic per resource, preserves the source until a future transfer date, and reports per-resource outcomes, but it has no user-facing caller. Request status updates lack an expected-state predicate: review/reject actions can change a fulfilled request's status, leaving fulfillment data and status contradictory. Scheduled-release processing also predicates on status but not the expected planned date, so concurrent rescheduling needs live-race verification.

## Analytics / Forecasting

Cross-module analytics intersects actor-visible Resource and Performance IDs before scoring aggregates and applies bounded pagination after filtering. The main project filter is wired. The UI declares `skillId` without applying it, and AI `searchWorkforce` declares project-name and skill filters that it silently ignores. AI `getTeamLead360` declares a lead ID but uses the caller's team. These are still XA-14/XA-25 partials, not merely cosmetic inputs.

A pure horizon probe found a 200% overload lasting entirely inside a longer reporting window; the current horizon routine catches it. A department probe with one 150% person and one 0% person produced 100% free capacity, as expected. The release-to-Bench function checks all assignments at the future release boundary and suppresses a false Bench warning when a replacement exists. Snapshot capacity and “conflict anywhere in horizon” are distinct concepts in the implementation. Live database/UI checks for all combinations of team, lead, skill proficiency, score range, availability window, and release window were not completed; full filter correctness is not certified.

## Import / Export

The live Performance CSV route uses the central encoder. Controlled probes of `=1+1`, `+CMD`, `-1+2`, `@SUM(A1:A2)`, commas, quotes, tabs, CR, and LF showed formula-prefix neutralization and CSV quoting/sanitization. Imported employees receive random password material and inactive status, rather than a shared usable credential. The parser and actions implement quoted fields, row/file limits, per-row reporting, command reuse, and separate skill-catalog permission checks; no real database import transaction was run.

`src/lib/resourceExport.ts` is still a separate formatter that emitted the formula-leading probe values without neutralization. It has no production caller, so this is a latent unsafe helper, not an observed live export exploit. Resource CSV export routes and the claimed admin import page are absent. Project-manager import resolution still uses a partial-name `contains` lookup, which can choose ambiguously. Capacity validation inherited by assignment import has the interval gap above. XA-19 and XA-21 remain partial.

## XOne AI

The registry contains **17 unique read-only tools**; no registered tool writes allocations, releases, requests, reviews, scores, approvals, or skills. Tool definitions are capability-filtered; the executor checks permissions and row access, rejects unknown or wrongly typed arguments, applies per-tool limits, and returns structured errors. History roles/count/size, tool-call count, per-call timeout, and whole-turn timeout are bounded. Mock responses use registered definitions and terminate after the tool result. The actual provider transport is OpenAI Chat Completions-compatible; documentation describes other providers through compatible gateways rather than claiming native transports. No live provider call was made.

Some declared inputs are ignored as described above. `getPerson360` renders a real zero score as “No data” because it uses a truthiness check; it also catches optional context failures to empty collections, which can blur “unavailable” and “none.” The retrieval guard is a bounded prompt/routing control, not proof against all possible unsupported organizational answers. These gaps prevent full certification of AI answer correctness, even though the original broad AI authorization bypass has been addressed.

## Operational Audit

The operational inventory was traced against representative authoritative paths: password reset, approval, assignment, candidate allocation, project mutation, import, and settings. They call `writeOperationalAudit(tx, ...)` within the same application transaction where claimed. A mocked rollback harness verifies that a rejected audit write aborts its mocked command; there was no disposable MySQL to establish actual database rollback under connector failures. Diagnostic `logAudit` remains separate from required transactional records. No claim of live rollback verification is made.

## Notifications / Reminders

In-app notification persistence precedes optional email delivery; mock behavior tests cover missing and failing email. Review submission/approval/return, resource request/candidate/assignment/release events, and reminder sweeps have production wiring and idempotency keys. Weekly, monthly, quarterly, and annual reminders derive periods and deadlines and repeated mocked sweeps avoid duplicate persistence. The nonweekly `isoWeekLabel` failure above interrupts approval/return notification after a committed decision. Resource request messages and the creation redirect target the missing `/resources/requests/[requestId]` page, so their URL is not actionable for the Team Lead.

## Performance / N+1

Management 360, Team Lead 360, and cross-module analytics use actor-aware batch reads; the 2-user versus 40-user fixture shows constant top-level mocked service-call counts. This is useful evidence, though it does not measure actual nested SQL queries or latency. `ScoreHistoryList` still fetches all of a user's scores and filters by month in application memory, with no DB-level bound. Several public history/summary paths do have `take` or ranked-query limits. XA-29 is partial, and the unbounded history query compounds FA-01.

## Database Retention / Constraints

The current schema/migration adds restrictive foreign keys for important historical template, score, project, request, and assignment references; ordinary project deletion is not exposed and role deletion checks historical references. New score/approval indexes correspond to visible query shapes. They have **not** been verified on MySQL, so database retention behavior remains conditional on migration. `WeeklyScore` still uses a unique `(targetUserId, isoWeek)` key for arbitrary review labels rather than a period ID, and no database constraint enforces interval-wide allocation capacity. XA-30 is partial.

## Failure Isolation

Major dashboard/composition paths now return explicit AVAILABLE/PARTIAL/UNAVAILABLE states, and injection tests cover Performance, Resource, Skill, analytics, and AI failures. Optional navigation counts use `Promise.allSettled`, so one unavailable count need not crash unrelated pages. AI `getPerson360` still maps some failed optional reads to empty/absent values rather than an unavailable state. Genuine zero values need explicit null handling; the AI current-score example fails that check. No live dependency-outage exercise was performed.

## Repository Quality

Lint passed with zero errors and zero warnings; application and test TypeScript passed. A focused search found no newly broad rule-disable or build-error suppression introduced to manufacture the clean gate. The working tree was already extensively modified and untracked before this audit; the report evaluates that tree as-is. `git diff --check` passed. No claim is made that the work is committed, deployed, or merged.

## Test Quality

Vitest reports 34 files and 294 passing tests. The repository still contains approximately 49 source-text assertions in six test files; these should not be confused with runtime security proof. There are meaningful mocked behavior tests for authorization, finalized-review guards, candidate transactions, assignment validation, notifications/reminder idempotency, failure isolation, AI executor bounds, and CSV/import behavior. They do not cover the nonweekly-history crash, interval-wide allocation confirmation, real MySQL transaction/race behavior, browser navigation, or an external AI provider. The earlier 233-test/failed-lint final-audit file was stale for this tree.

## Feature Truthfulness

The core scoring, approvals, Resource assignment/request, forecasts, and scoped analytics are real production paths, with the defects noted here. Resource export functions and bulk-transfer helpers are service-only. Resource import Server Actions exist but no admin import page links to them. Resource request detail is neither implemented nor reachable despite live links. Notes and some extended Resource tools remain service-only. Counting a service function as a completed user feature materially overstates the product.

## Persona Navigation

Employee, Team Lead, Resource Manager, Performance Manager, Management, and Super Admin navigation and capability gates were inspected. The 40 capability keys are represented in admin-role configuration, and ordinary route/action guards exist. The Team Lead request list and create action both link/redirect to `/resources/requests/[requestId]`, but only `/admin/resource-demand/[requestId]` exists; the latter has different permissions. This is a broken core journey, not a permission-safe substitute. Generic “Admin full access” copy is imprecise for a delegated AdminRole whose capabilities can be limited.

## Error / Upload Handling

Effective error boundaries exist at root, Performance, Resources, Admin, Analytics, and Team. Server Action transport is configured above the application's 5 MB image limit; behavioral tests exercise supported at-or-under-limit uploads, over-limit rejection, and unsupported MIME rejection. This does not establish malware/content-sniffing protection, which was not claimed. XA-35 is fixed for the originally scoped mismatch.

## Seed Safety

The destructive Resource seed checks non-production mode plus two explicit opt-in flags before opening its adapter or deleting records. However, it deletes assignments, requests, teams, projects, and skills **before** checking that enough users exist to populate the demo; if that later precondition fails, data have already been erased. The flags also assert disposability without parsing the actual database name. XA-36 is partial: the initial guard helps, but not every intended safety condition precedes deletion.

## Migration Status

**DATABASE MIGRATION VERIFICATION OUTSTANDING.** No fresh or upgrade migration was run against a disposable MySQL database. The migration guide correctly discloses that condition. The shell guard in `scripts/verify-migrations.sh` only checks whether `DATABASE_URL` contains the substring `xone_verify` anywhere; it could accept a hostname or parameter bearing that text while the actual database path names another database. This is FA-04 and should be corrected before using the script as a safety boundary. No unsafe migration command was executed in this audit.

## Future Module Compatibility

One User identity, stable Project IDs, shared Role and Skill IDs, restrictive historical FKs, and actor-aware public DTOs provide a plausible base for future HR/Project/Skill modules. Boundaries remain logical rather than enforced: AI and composition still import some internal services, and Role mixes organizational, Performance, and security semantics. Skill proficiency is user-editable and should not be treated as externally verified qualification. Future modules need explicit ownership/versioned contracts and deployed retention migrations; no duplicate Project/User identity is required by the current schema.

## Documentation Accuracy

| Claim | Classification | Evidence |
| --- | --- | --- |
| Clean TypeScript, Prisma, lint, 294 tests, webpack build | VERIFIED | Independently reproduced; standard build remains network-blocked. |
| Core Performance, Resource, and analytics user flows | PARTIAL | Reachable flows exist, but FA-01 and interval-capacity defects remain. |
| Resource CSV export as a user-facing capability | MISLEADING | Resource formatter has no production route/UI caller; report CSV routes are Performance-only. |
| Resource CSV import via an admin page | MISLEADING | Actions exist, but `src/app/admin/import/page.tsx` does not. |
| Request details via Team Lead URL | NOT IMPLEMENTED | Links exist, corresponding detail page absent. |
| “No remaining code blockers” in P3C result | MISLEADING | This audit demonstrates High and material Medium residual code defects. |
| Migration/retention verified in database | PARTIAL | Schema and guide exist; disposable database verification outstanding. |

The Resource import/export claims in `docs/XONE_V1_FEATURE_INVENTORY.md` and `docs/XONE_V1_CAPABILITIES.md` therefore need reclassification before a maturity claim. This audit did not edit those files.

## Original Finding Closure Table

| ID | Original Severity | Final Status | Evidence |
| --- | --- | --- | --- |
| XA-01 | CRITICAL | VERIFIED FIXED | Attention actor scope and P0 persona behavior tests. |
| XA-02 | CRITICAL | VERIFIED FIXED | Resource/Performance scopes intersect in analytics and guarded views. |
| XA-03 | HIGH | VERIFIED FIXED | AI route, definitions, executor, and row-level capability checks. |
| XA-04 | HIGH | VERIFIED FIXED | Root-target reset denial and session-version revocation. |
| XA-05 | HIGH | VERIFIED FIXED | Explicit root flag; role deletion/admin-role assignment cannot create root. FA-02 is a separate lifecycle bypass. |
| XA-06 | HIGH | PARTIAL | Templates/period workflows exist; nonweekly labels crash history/notification and can collide. |
| XA-07 | HIGH | VERIFIED FIXED | APPROVED/CLOSED normal resubmission blocked; decision predicates guard concurrency. |
| XA-08 | HIGH | PARTIAL | Historical snapshots exist, but rejected resubmission replaces active snapshot without a complete prior snapshot in revision history. |
| XA-09 | HIGH | PARTIAL | Candidate association, replay, headcount, and transaction improved; allocation-time capacity and terminal request status remain weak. |
| XA-10 | HIGH | PARTIAL | Basic invariants exist; interval-wide overload bypass and bulk-release validation gap remain. |
| XA-11 | HIGH | VERIFIED FIXED | Team Lead project/team scope and proposal confirmation verified in code/tests. |
| XA-12 | HIGH | VERIFIED FIXED | Management aggregation uses typed availability and real Resource/Performance data; no original fabricated-zero path found. |
| XA-13 | HIGH | VERIFIED FIXED | Team Lead 360 allocation uses effective assignments and deduplicated aggregation. |
| XA-14 | MEDIUM | PARTIAL | Project filter wired; analytics UI skill and AI search filters are still ignored. |
| XA-15 | MEDIUM | PARTIAL | Horizon, department, and Bench probes pass; remaining release/project risk combinations lack end-to-end proof. |
| XA-16 | MEDIUM | VERIFIED FIXED | RELEASED assignment remains effective before actual release; controlled historical probe passed. |
| XA-17 | MEDIUM | PARTIAL | Serializable/expected-state guards improved; scheduled-release date race and live concurrency remain unverified. |
| XA-18 | MEDIUM | VERIFIED FIXED | Service-level transfer is atomic per resource and preserves future source allocation; no UI caller. |
| XA-19 | HIGH | PARTIAL | Live Performance CSV safe in probe; unwired Resource formatter still emits formula-leading cells. |
| XA-20 | HIGH | VERIFIED FIXED | Random credential material and inactive imported accounts. |
| XA-21 | MEDIUM | PARTIAL | Parser, limits, per-row commands, permissions improved; import UI absent, ambiguous project-manager lookup and interval-capacity gap remain. |
| XA-22 | HIGH | PARTIAL | Behavioral tests now cover high-risk paths, but 49 text assertions and no live DB/browser tests leave material gaps. |
| XA-23 | MEDIUM | PARTIAL | Actor-aware contracts improved, but some public helpers/internal consumers lack enforced boundary ownership. |
| XA-24 | MEDIUM | PARTIAL | Runtime argument/history/time/tool bounds implemented; retrieval/failure truthfulness remains imperfect. |
| XA-25 | MEDIUM | PARTIAL | Compatible-gateway provider claims corrected; several AI tool parameters are ignored. |
| XA-26 | MEDIUM | VERIFIED FIXED | All 40 capability keys exposed in AdminRole configuration. |
| XA-27 | MEDIUM | VERIFIED FIXED | Representative authoritative writes include audit in transaction; only mocked rollback was tested. |
| XA-28 | MEDIUM | PARTIAL | Durable multi-frequency reminders/notifications exist; nonweekly approval/return notification can fail and request URLs are dead. |
| XA-29 | MEDIUM | PARTIAL | Major batch compositions fixed in mocked fixtures; score history is unbounded and nested SQL costs unmeasured. |
| XA-30 | MEDIUM | PARTIAL | Restrictive FKs/indexes added but unapplied; period-key and interval invariants remain weak. |
| XA-31 | MEDIUM | VERIFIED FIXED | Session revocation and local login throttling implemented; distributed limiter is a deployment condition. |
| XA-32 | MEDIUM | PARTIAL | Typed composition availability and nav isolation exist; AI still maps failures/zero to absence. |
| XA-33 | MEDIUM | VERIFIED FIXED | Independent lint, TypeScript, Prisma, tests, and webpack gate results pass. |
| XA-34 | LOW | OPEN | Team Lead request detail route missing; Resource import/export user-facing claims unwired. |
| XA-35 | LOW | VERIFIED FIXED | Major error boundaries and upload transport/application limits align. |
| XA-36 | MEDIUM | PARTIAL | Initial destructive-seed opt-ins precede deletes, but user-count precondition follows deletes. |

## New Findings

**FA-01 — HIGH — Generalized review labels crash ordinary Performance flows.** A valid nonweekly ReviewPeriod label is written into an ISO-week field, then passed to ISO-week formatting in score history and post-commit approval/return notifications. Controlled pure probes threw `RangeError` for monthly and quarterly labels. Duplicate free-form labels also collide under the current unique key. Evidence: `src/lib/scoring.ts`, `src/lib/isoWeek.ts`, `src/components/ScoreHistoryList.tsx`, and `src/app/approvals/[scoreId]/actions.ts`. This overlaps residual XA-06/08/28 but is newly specific and release-blocking.

**FA-02 — MEDIUM — Delegated operators can restore a root account.** Suspend/deactivate protect root targets, but unsuspend/reactivate lack equivalent target checks. Evidence: `src/app/admin/users/actions.ts` actions. This does not itself disclose credentials or grant root to the operator, but it defeats a root lockout decision.

**FA-03 — MEDIUM — User-facing Resource import/export is documented but unreachable.** Capability and feature-inventory docs call both user-facing; the Resource export service has no route/UI caller, and admin import has actions without a page. Evidence: `docs/XONE_V1_CAPABILITIES.md`, `docs/XONE_V1_FEATURE_INVENTORY.md`, `src/lib/resourceExport.ts`, and `src/app/admin/import/actions.ts`. The missing request detail route is separately tracked under XA-34.

**FA-04 — MEDIUM — Migration guard checks a URL substring, not the database name.** The script accepts any `DATABASE_URL` containing `xone_verify`; the text could be outside the database path. Evidence: `scripts/verify-migrations.sh` line 10. This is a safety defect in the verification script, not evidence that a production migration was run.

## Remaining Code Risks

The release-blocking code work is to give ReviewPeriod a stable identity throughout scoring/history/notifications and to check capacity across every interval boundary, including candidate and import paths. A request detail page or corrected destinations are necessary for the live Team Lead workflow. The root unsuspend/reactivate asymmetry and migration-script guard should be closed before operational sign-off. Remaining partials include historical resubmission snapshots, request terminal-state transitions, AI ignored arguments and zero/unavailable truthfulness, the latent Resource CSV formatter, bounded score-history querying, and seed precondition ordering. These are code risks, separate from live-environment verification.

## External / Deployment Conditions

After code remediation, verify fresh and upgrade migrations plus rollback/constraint behavior on a genuinely disposable MySQL database; run concurrency probes for approval, candidate allocation, capacity, and scheduled release; configure distributed login/AI throttling before multi-instance deployment; exercise real provider and email failures; and run browser persona journeys. The ordinary build's Google Fonts fetch requires network access or a font-packaging change, while the webpack build already passes. None of these external conditions explains away FA-01, XA-10, or XA-34.

## Final Recommendation

Do not certify XOne V1 as mature yet. Correct the demonstrated review-label crash and interval-capacity bypass, restore the Team Lead request journey, resolve the root lifecycle and migration-guard defects, and reclassify unwired features. Then repeat the independent gates and targeted behavioral probes; use a disposable MySQL database for migration and transactional verification before release.

XONE V1 NOT YET MATURE
