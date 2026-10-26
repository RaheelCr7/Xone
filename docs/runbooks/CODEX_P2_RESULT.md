# XOne P2 — Analytics, Forecasting, Import/Export & AI Operational Correctness

## Overall Status

COMPLETE

## XA-14

FIXED — analytics now applies project, team, Team Lead, availability, release-window, skill/proficiency, performance, sorting, and service-level pagination filters without silently dropping inputs.

## XA-15

FIXED — forecast conflict detection evaluates assignment start and release boundaries across the horizon; department availability sums each person’s free capacity.

## XA-16

FIXED — released assignments are retained in forecast inputs and all changed resource paths use the shared effective-date rule.

## XA-18

FIXED — bulk transfer uses documented atomic-per-resource transactions. A failed target leaves its source unchanged and is returned with a reason; future transfers schedule the source release at target start.

## XA-19

FIXED — the central CSV encoder neutralizes formula-leading values, safely quotes commas/quotes/tabs, and normalizes line breaks. Headers use the same encoder.

## XA-20

FIXED — employee import creates a high-entropy hashed temporary credential and an inactive account. It does not expose the temporary credential or create a predictable active login.

## XA-21

FIXED — import parsing supports escaped quotes, quoted commas, multiline fields, CRLF/LF, row/file limits, exact stable resolution, per-row writes, duplicate assignment checks, and catalog-skill permission separation.

## XA-24

FIXED — AI history permits only bounded user/assistant messages; tool calls reject unknown/mistyped/invalid arguments, have an eight-call total budget, individual tool timeout, whole-turn timeout, tool-outcome logging, and a route-level internal-fact provenance guard.

## XA-25

FIXED — provider health requires a base URL for non-OpenAI compatibility modes, compatibility documentation accurately describes OpenAI-compatible gateways, and mock calls only registered tools and terminates after tool output.

## Analytics Filter Correctness

`CrossModuleFilter` now implements its resource, skill, performance, project, team, Team Lead, availability, and release-window predicates. Stable `projectId` and `projectTeamId` are exposed through the resource public contract. Skill proficiency is checked against the same selected skill.

## Analytics Breakdowns

Breakdowns derive from filtered results and preserve zero KPI values through explicit null checks.

## Pagination / Sorting

Filtering precedes bounded service-level pagination (default 50, maximum 100). Name, allocation, capacity, release date, performance score, and trend sort keys are supported.

## Forecast Semantics

Forecast snapshots remain a date snapshot. Horizon conflict detection is explicitly interval-aware and samples assignment start/release boundaries between today and the requested horizon.

## Future Conflict Detection

`calculateHorizonOverallocation` detects a conflict that starts and ends before the horizon’s final date.

## Department Capacity

Available departmental capacity is the sum of `max(0, 100 - person allocation)` for each person; an overallocated person cannot erase another person’s availability.

## Project Release Risk

Release-risk calculations retain gross outgoing capacity. Attention bench risk now evaluates the complete assignment state at the release boundary, so replacement assignments suppress false bench notices.

## Historical Assignment Semantics

Forecast data retains RELEASED rows so historical queries respect actual release boundaries. Delayed release processing records each assignment’s planned business date as its actual release date.

## Bulk Transfer

Bulk transfer is atomic per resource with explicit `transferred` and `failed` outcomes. Source assignments are validated and remain unchanged when target validation or creation fails.

## CSV Export Security

`escapeCsvCell()` is the shared export policy for all `toCsv()` callers.

## Employee Import Credentials

Imports use a per-account 256-bit random temporary secret, only as a bcrypt input, and leave the account inactive for administrator activation/password reset.

## CSV Parser

The parser processes CSV records rather than physical lines and handles escaped quotes, quoted newlines, blank fields, CRLF, and LF.

## Import Transactions

Imports use documented per-row outcomes: valid rows commit independently; invalid rows are reported without mutation. Assignment writes flow through the central command validation and serializable assignment transaction.

## Import Duplicate Detection

Identical user/project/team/start-date assignments are skipped and reported as duplicates.

## Skill Import Permission

Managing user skills alone cannot create a catalog skill. A missing catalog skill requires `canManageSkills`.

## AI History Validation

History is limited to 20 user/assistant messages, 2,000 characters each, and 12,000 characters total. Privileged client roles are rejected.

## AI Tool Validation

Tool schemas are enforced at runtime for required properties, unknown fields, types, enums, and limits.

## AI Tool Limits

The route enforces an eight-call total budget across all provider iterations.

## AI Timeouts

Tools have a 10-second maximum and the complete provider/tool turn has a 45-second maximum.

## AI Provenance

An internal XOne-data question that ends without authorized retrieval returns that authorized data was unavailable rather than a tool-free factual answer.

## AI Logging

Tool failures produce PARTIAL interaction status; unhandled provider/turn failures produce FAILED status.

## Provider Architecture

The provider implementation uses the OpenAI Chat Completions protocol. Non-OpenAI named modes require an explicitly configured OpenAI-compatible gateway and API key; the mock is development/test only.

## Mock Provider

The mock selects only a registered available tool and returns a deterministic final response after tool data instead of re-triggering tool calls.

## Public Contract Changes

`ResourceAssignmentRef` now contains stable `projectId` and `projectTeamId` for analytics filtering.

## Database Changes

None in P2.

## Database Verification Status

No P2 migration was created. The existing P1 live-migration status remains LIVE MIGRATION UNVERIFIED.

## Behavioral Tests Added

Added four runtime P2 tests in `src/lib/p2Operational.test.ts`: CSV formula/structure safety, multiline parser correctness, conflict-inside-horizon detection, and person-level department capacity.

## Full Test Suite

Previous: 228  
Added: 4  
Total: 232  
Passing: 232  
Failing: 0

## P0 Security Regression

PASS — P0 behavioral coverage remains in the passing suite.

## P1 Integrity Regression

PASS — P1 template, review, candidate, assignment, and management coverage remains in the passing suite.

## TypeScript

PASS — `npx tsc --noEmit --incremental false`.

## Prisma

PASS — `npx prisma validate`.

## Repository Lint

NOT CLEAN — `npm run lint` reports 98 existing `no-require-imports` errors and 53 warnings. No repository-wide lint cleanup was performed.

## P2 Changed-File Lint

PASS — 0 errors and 37 warnings. Warnings are existing unused imports/directives in the affected modules; P2 introduces no ESLint errors.

## Build

Normal Turbopack build was attempted and is blocked by unavailable Google Fonts network access for Geist and Geist Mono. `npm run build -- --webpack` PASS: optimized production build, TypeScript, and all 42 static pages completed.

## Files Changed

P2 changes are in the analytics, forecast, attention, resource public/candidate/bulk/release/import services; CSV formatter; import and analytics pages; AI provider, registry, and route; and `src/lib/p2Operational.test.ts`.

## New Findings

No new P2 correctness defect was found in final verification. The process-local AI limiter is documented local-only behavior and is not distributed production rate limiting.

## Remaining P2 Blockers

None for code completion. Production rollout should still apply and verify the earlier P1 migration in staging and use a distributed rate limiter before multi-instance AI deployment.

P2 OPERATIONAL CORRECTNESS VERIFIED — READY FOR P3
