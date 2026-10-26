# XOne V1 Independent Codex Audit

## Overall Verdict

**NOT YET MATURE**

Audit date: 2026-09-20. Target: the actual working tree at `/Users/raheel/Desktop/C Workspace/kpi-scorecard`, including existing uncommitted and untracked implementation files. This is not a review of HEAD alone.

## Executive Summary

XOne has a useful working foundation: one User identity, stable Project IDs, a shared skill catalog, weighted weekly scoring, approval steps, resource assignments, deterministic matching, and substantial pure calculation tests. The claimed maturity, privacy guarantees, historical integrity, and complete module separation are not supported by the implementation.

Two critical privacy findings invalidate operational readiness. Any authenticated employee receives organization-wide Attention information, including other users' performance-warning identifiers. Resource capabilities also unlock individual Performance summaries/history and cross-module analytics; assigning any Admin Role sets `isAdmin`, which grants global access in the older Performance scope helper. AI has additional scope and capability bypasses.

Versioned KPI templates, effective dating, generalized review-period management, structured review comments, and evidence are predominantly schema additions with no production workflow. Approved weekly reviews can be overwritten, replacing scores and approval records. Candidate fulfillment can be replayed, linked to the wrong request, and exceed demand without a transaction. Management metrics include fabricated zeros, while allocation and analytics logic diverge between screens.

The independently observed quality baseline is TypeScript PASS, 207/207 tests PASS, lint FAIL with 104 errors and 67 warnings, and a successful alternate webpack production build. The standard Turbopack build could not complete in this environment. The successful build lists 50 routes including the framework not-found route, not 46. Forty-nine tests inspect source text; none of the checked-in tests invoke the AI authorization executor, score submission, approval actions, or candidate allocation workflow.

The findings below distinguish executed isolated probes, source-confirmed behavior, and risks requiring live integration testing. No source code, configuration, migrations, or database records were changed. Only this report was added; builds produced ordinary ignored build artifacts. Audit probes and command logs are in `/tmp/xone-codex-audit/` and are not application changes.

## Quality Gate Verification

| Gate | Independently observed result | Detail |
|---|---|---|
| Runtime | Node v22.15.0; npm 10.9.2 | Installed Next.js reports 16.3.0; Vitest 4.1.10. |
| TypeScript | **PASS**, exit 0 | `./node_modules/.bin/tsc --noEmit --incremental false`; no diagnostics. |
| Lint | **FAIL**, exit 1 | `npm run lint`: **171 problems: 104 errors, 67 warnings**. No fixes run. |
| Automated tests | **PASS**, exit 0 | `npm test`: **17 files, 207 passed, 0 failed, 0 skipped reported**, 953 ms. No runtime warnings reported. |
| Standard production build | **Not verified successful**, exit 1 | Initial `npm run build` failed fetching Geist and Geist Mono: 2 warnings, 2 font errors. |
| Standard build with network escalation | **Environment-blocked**, exit 1 | Font issue progressed; Turbopack failed processing `globals.css` because creating a process that binds a port returned `Operation not permitted`. This is not evidence of a CSS application defect. |
| Alternate production build | **PASS**, exit 0 with network escalation | `npm run build -- --webpack`: compiled, completed TypeScript, generated 42/42 static-page work units, collected traces. No warnings in successful output. Without network escalation this variant also failed font DNS resolution. |
| Route count | **50 output entries** | Includes `/_not-found`; **49 application page/route entries**. Proxy is separately listed. Static-page work units are not the route count. |

Logs: `/tmp/xone-codex-audit/typescript.log`, `lint.log`, `tests.log`, `build.log`, `build-network.log`, `build-webpack.log`, `build-webpack-network.log`.

There is no `ignoreBuildErrors` or lint bypass in `next.config.ts`. A successful build does not include a successful independent ESLint gate. `tsconfig.json` enables strict mode but sets `skipLibCheck: true` and excludes `src/**/__tests__/**`; tests adjacent to source outside those directories remain included. Vitest transpiles tests and globally mocks Prisma and `server-only` through [src/lib/ai/__tests__/setup.ts](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/__tests__/setup.ts>). Numerous files disable `no-explicit-any`; unused suppressions also contribute warnings.

The report's previous “0 lint errors” claim is false for this tree. Its total of 207 tests is correct, but its assertion that `finalRegression.test.ts` adds 18 tests is stale: that file contains 19.

## Architecture

The actual architecture is a Next.js App Router monolith with server components, server actions, Prisma/MySQL, a custom signed-cookie session, and mostly flat `src/lib` domain services. Four public-contract files provide read projections, while pages, AI tools, and Insights also import internal services or query their tables directly. Logical domains exist; enforced module boundaries do not.

| Claimed area | Actual assessment |
|---|---|
| Core | User, Department, Role, AdminRole, authentication, hierarchy, audit, notifications are real shared structures. Authentication returns an ORM User with role and adminRole internally. |
| Performance | Working weekly scoring system plus largely unwired maturation schema. |
| Resource Management | Working project/team/assignment/request workflows, with validation, scope, and concurrency gaps. |
| Skills | One Skill catalog and UserSkill relation, with basic CRUD and matching. Implementation and permissions remain named/located under Resource services. |
| Project foundation | One stable `Project.id`; assignment foreign keys already reference it. Ownership is contradictory in documentation: both Resource and Project Foundation claim Project. |
| Insights | Mixture of composition, direct queries, duplicated allocation rules, and placeholder aggregates. |
| AI | A 17-tool registry over public services and internal services/tables, with one generic OpenAI-compatible transport and a keyword mock. |

A local dependency scan of 156 non-test TS/TSX source files found **no circular import components** among resolvable local static imports, literal dynamic imports, and `require` calls. This does not validate architectural boundaries or all runtime module resolution.

The largest concentration points are `UsersListClient.tsx` (532 lines), `ai/toolRegistry.ts` (504), `resourceForecast.ts` (488), `admin/users/actions.ts` and `resourceImport.ts` (413 each). Size alone is not a blocker, but the registry combines authorization, query resolution, presentation, and domain access; the import service combines four domains and CSV parsing.

**User identity:** verified single person identity. No parallel Employee/ResourcePerson model was found. Assignments, scores, skills, teams, project managers, and audit actors generally reference User. Username/email uniqueness and UserSkill uniqueness are real. Future HR can attach an EmployeeProfile keyed to User.id. Current employment state is only `isActive`/`isSuspended`, with no employment periods or organization-history snapshots. These are future extensions, not duplicate identities.

**StaffRole:** schema name is `Role`, not `StaffRole`. ResourceRequest and User use its ID directly, so future modules need not import Performance internals to reference a staff role. However, Role contains Performance-specific `warningPolicyApplies`, KPI/template relations, and the security-bearing `isTopOfHierarchy` flag; administration is “Staff Roles & KPIs.” This is shared storage with mixed responsibilities, not a clean standalone organizational contract.

**Project:** milestones, RAID, deliverables, status reports, and change requests can be added as child models referencing the existing Project.id. No second Project identity or reassignment migration is inherently needed. Project deletion cascades into assignments/requests, and all current project writes live under Resource services; both require design work before a larger Project module.

**Skills:** Skill/UserSkill can be reused across HR, Engineering, Projects, and Resource Management. Unique `(userId, skillId)` is sound. Missing assessment source, assessor, verification, validity, and history limit their use as authoritative qualifications. Users can edit their own proficiency, so the current catalog represents skills claims rather than verified HR/Engineering competence.

**Public contracts:** function counts are correctly documented: Performance 5, Resource 6, Skill 3, Project 3. The four files return mapped DTOs, not whole ORM entities. However, none authenticates a viewer or checks viewer scope. Accepting `scopeUserIds` does not make those IDs authorized. Resource DTOs omit project IDs, which has already led to a skipped project filter. DTOs use loose status strings and server Date/Map values; versioning is undocumented. Batch-named functions often loop and perform per-user queries. Project public functions have no meaningful production consumers found; imports in composition are unused while AI uses internal project services.

## Performance Domain

| Capability | Verification |
|---|---|
| Role KPI definitions and weights | Implemented CRUD; weighted math normalizes actual weight totals and falls back to equal weights if all are zero. |
| Weekly scoring/submission | Implemented; action verifies current direct-report relationship and validates rating literals. |
| Multi-step approvals/rejection | Implemented; actions require the current approver and pending status before writes. Concurrency guards are insufficient. |
| Resubmission | Implemented as an upsert that deletes/recreates score items and approval steps; no immutable revision history. |
| Employee acknowledgment | Implemented with ownership and approved-status checks. |
| Warnings | Implemented using recent approved weekly scores and configurable threshold/count. Missing calendar weeks do not break the streak; this is explicitly documented in code. |
| KPI template versions/effective dating | Schema only in production paths inspected. No activation, selection, or snapshot assignment workflow. |
| ReviewPeriod and four frequencies | Schema only; submission, uniqueness, warnings, trends, and reminders remain tied to ISO weeks. No manual open/close actions found either. |
| MANUAL/HYBRID/SYSTEM | Enum and schema fields exist. No type-based scoring or system evidence ingestion. Documentation partly acknowledges this as architecture. |
| Structured comments/evidence | Schema exists; production submission only captures a single `comment`; no evidence write/read workflow found. |
| Calibration | Real aggregate distribution of all approved scores by scorer. No period/template controls, assessment intervention, or explicit Performance capability. |
| Performance 360 | Real rendering of summary/history/Resource context, but wrong authorization domain and zero-score handling. |

Repository searches excluding generated code and tests found no operational uses of `kpiTemplate`, `reviewPeriod`, `templateVersion`, `whatWentWell`, `nextPeriodFocus`, `employeeComment`, or `performanceEvidence`. `improvementAreas` occurs as an unrelated derived dashboard metric. Seed scripts do not implement the missing workflows.

Historical scenario conclusions:

- Editing/deleting a master KPI does not automatically rewrite existing ScoreItem text/weight snapshots. This part is sound, including `kpiId` becoming null on deletion.
- “Template v1 → review → activate v2” cannot be exercised through the application: templates are not selected or activated, and submissions do not write templateVersion.
- A manager can submit again in the same week even after approval; the original values and approval decisions are replaced. The server action has no rejected-only/approved-lock guard.
- Old rows retain scorer and approval-step person IDs until overwritten, but current Role, Department, hierarchy, names, and warning policy are joined for display and scope. No role/department/manager-as-of snapshots exist. Changing managers changes who can see old reviews; resubmission rebuilds the chain using the new hierarchy.

## Resource Management Domain

Projects, project teams/leads, multi-project assignments, percentages, derived Bench, releases, requests, partial/full fulfillment statuses, candidate proposals, matching, skills, forecasting, and Resource 360 all have real implementations. The presence of these implementations does not establish safe end-to-end behavior.

| Capability | Assessment |
|---|---|
| Assign/edit resource | Live actions exist; creation checks only start-date allocation and permits a confirmation override. Numeric, date, membership, and lifecycle invariants are incomplete. |
| Future assignments | Effective-date math excludes them until start. Some composition/search paths calculate differently or ignore dates. |
| Schedule/change/cancel release | Live actions exist. Team-lead ownership is checked when the actor lacks broad release permission. No robust lifecycle/date guards. |
| Release All | Team-scoped bulk scheduling is wired. Query includes ACTIVE/RELEASE_SCHEDULED, not PLANNED. It is scheduling, not immediate release. |
| Scheduled release processor | Secret-protected cron exists. Only RELEASE_SCHEDULED rows are processed; ACTIVE rows with planned end dates from imports/candidates expire mathematically but do not transition to RELEASED. |
| History | Rows are retained in ordinary release operations, but retrospective calculations exclude all RELEASED rows and edits mutate original assignment facts. |
| Bulk assign/transfer/general bulk release | Service implementations exist in `resourceBulk.ts`; no production callers found. Transfer is not atomic and releases immediately even for future transfers. |
| Requests and partial fulfillment | Live, but repeated or mismatched candidate allocation breaks traceability/headcount. |
| Candidate formula | Verified: rounded Skill×0.6 + rounded AvailableCapacity×0.3 + 10 for role match. No KPI term. |
| Skills | Real catalog/user skill CRUD and matrix. Self-edit and Resource-only governance limit trust. |
| 7/30/60/90 forecast | Real point-in-time calculations, not continuous horizon conflict detection. |
| Demand aging | Wired analytics page. Lead-time calculation exists but has no production consumer. |
| Imports | Four server-action implementations exist, but no import page or production caller found. |
| Resource exports | Formatting helpers exist, but no Resource export route/UI caller found. |
| Notes | ResourceNote schema and service exist, but no production caller/UI found. |

Candidate selection first filters by mandatory staff role, so the 10-point role term is constant among the selected pool. Skill points use weighted exact skill matching plus minimum proficiency/years. Missing required skills add explanatory text rather than automatically excluding the candidate. No skills requirements gives 100 skill-match points before weighting. Available capacity is absolute free capacity, not percentage of the requested allocation satisfied. The UI renders overall/skill/availability values but does not expose the full returned explanation. The demand page separately retrieves KPI warnings without Performance authorization, even forcing warning-policy applicability to true. KPI is not part of the default rank, but its privacy is still breached.

### Allocation mathematics and dates

Executed pure-function probes against actual source, with no database:

| Scenario | Actual result |
|---|---|
| 0% | Bench; 100% free |
| 1% | Partially available; 99% free |
| 99% | Partially available; 1% free |
| 100% | Fully allocated; 0% free |
| 101% / 150% | Overallocated; free capacity clamped to 0 |
| 60% + 50% overlapping projects | 110% |
| 100% release and 100% start at the same instant | 100%, no double count |
| Future assignment before start | Excluded |
| CANCELLED assignment | Excluded |
| Actual release at effective date | Excluded |
| Planned release at effective date | Excluded |
| RELEASED assignment queried before its actual release | **Incorrectly 0%**, expected its historical allocation |

`plannedReleaseDate` is exclusive in the central math: it is the first date/instant no longer effective. The old bullet saying `>=` in `resourceAllocationMath.ts:20` contradicts the correct executable `<=` exclusion. Capacity and forecast functions duplicate the rule. Team Lead 360 ignores dates entirely; import overallocation warnings sum status-selected rows without intervals. `resourceCapacity.ts` mixes end-minus-one-millisecond with next-day arithmetic and treats requested range end inclusively; a request ending at midnight can be marked conflicting with an assignment that starts exactly when the request ends. This is inconsistent with assignments created from that request using an exclusive planned end.

“Today” is also inconsistent: several search/forecast helpers normalize to local midnight while Resource context uses the current instant; direct assignments default startDate to the current instant. Same-day assignments can therefore be absent from search/forecast until the next day.

Inactive users are excluded from board/bench/forecast loaders, but direct public resource calls still return them and assignment mutation accepts an inactive user ID. There is no persisted authoritative `isBench` or `isOverallocated`; the schema's UtilizationStatus enum is not itself persisted Bench state.

## Cross-Module Integration

Resource 360 and Performance 360 mostly compose public reads, but their gates equate Resource visibility with Performance visibility. Team Lead 360 queries assignments/skills/requests directly, recomputes allocation, and pulls Performance for project-team members regardless of their reporting hierarchy. Management 360 uses public functions alongside internal forecast/demand services and direct team queries. Analytics uses public per-person reads but never computes an authorization intersection. Attention queries Performance approvals directly and uses internal demand statistics.

Shared Nav queries both domains on every authenticated page; an unavailable Resource table can break a Performance page before its own fallback logic runs. Catching errors as null/empty/zero in composition provides some local fallbacks, but silently presenting zero is not verified failure isolation.

## Permissions

The personas are informal combinations of User/AdminRole/Role fields, not six independently enforced policy profiles. There are **34 AdminRole capability booleans**, not the claimed 40+. There are no dedicated Performance capability flags. Only eight legacy Core flags can be configured through the Admin Role editor/actions.

| Persona | Page/service assessment |
|---|---|
| Employee | Legacy personal score and own acknowledgment gates are sound; ordinary employee can access organization-wide Attention facts. Organization-wide announcements/profile images also mean “own data only” is not literally a global policy. |
| Team Lead | Direct-report scoring and fallback team-owned release checks exist. Resource board/360/AI can enumerate unrelated users with canViewResources. Project-team Performance visibility differs from reporting-tree visibility. |
| Resource Manager | Resource mutation requires capabilities, but Resource visibility leaks individual KPI data. Assigning an Admin Role via the UI sets isAdmin and grants all legacy Performance scope. |
| Performance Manager | No explicit profile/capabilities. Ordinary scoring is hierarchy-based; admin-wide Performance access cannot be cleanly separated through this model. canViewAuditLog also grants calibration. |
| Admin | An arbitrary Admin Role causes broad Performance visibility even if its flags are only unrelated Core/Resource privileges. Password-reset permission can target Super Admin. |
| Super Admin | Bypasses all capability checks based on isAdmin and null roleId. Nulling a staff role through deletion can accidentally manufacture this state. |

Server actions normally call authentication/capability helpers themselves; page hiding is not the main security mechanism. However, those helpers do not provide ownership automatically. Internal `server-only` services are not independent HTTP endpoints, but they provide no policy backstop when callable routes/actions pass attacker-selected IDs.

## Analytics

Allocation/Bench/overallocation/available-capacity/status filters are implemented in the service. Department/role/manager and some skill/score-range filters also exist there. Many are not wired into the page. Project filter intentionally does nothing because the Resource DTO lacks projectId. Team, Team Lead, release-range, and availability-until fields are declared but ignored. Minimum skill proficiency can be satisfied by a different skill than the requested skill. AI workforce search ignores its advertised skill and projectName inputs.

The page renders the complete result set with no sort controls, pagination, time-window/custom-date selector, or export action. Department/role/project KPI averages are initialized to null and never computed; project availability/status counts remain zero. Zero KPI values are discarded or treated as missing, biasing aggregates. Results and aggregate counts are computed over all active users without intersecting Performance and Resource permissions. There is no cross-module export path to certify as “permission-safe.”

## Attention Centre

No persisted duplicate Bench/warning state and no read/dismiss persistence were found. Notification read state updates only Notification rows. These are positive boundaries.

Persona scoping fails: `/attention` passes every active user ID to a service that never gates the Resource, Performance, or Demand sections. Only approval counts use the current approver. The forecast “will become Bench” conclusion subtracts a current assignment instead of checking future assignments on the release date. Categories SYSTEM/PERFORMANCE are declared without corresponding complete producers, and current Bench/missing/overdue review producers are absent. It is not purely a composition of authoritative facts.

## XOne AI

**Exactly 17 unique registered tools**, with duplicate-name validation at module load. All 17 are exposed to the provider irrespective of the caller's permissions. Required capability arrays use **OR** (`some`), not intersection. The broad canUseAI and four AI-domain flags are not enforced by the chat route or executor.

| Tool | Actual gate and data access | Audit result |
|---|---|---|
| searchResources | canViewResources; internal candidate search | Global search; no caller scope; department/availableOnly not effectively applied. |
| getResourceDetails | canViewResources; raw User/assignments and internal warning service | Arbitrary user ID allowed; KPI warning disclosure. |
| getBenchResources | canViewBench **or** canViewResources; global forecast loaders | No team/resource row scope. |
| getUpcomingReleases | canViewResources; internal global release query | No team scope. |
| searchProjects | canViewProjects; raw Project query | Global project catalog; unvalidated limit/status. |
| getProjectDetails | canViewProjects; internal full project loader | Returns only ID/name/status, despite fuller advertised description; no membership check. |
| getOpenResourceRequests | canViewAllRequests **or** canViewResources; raw request query | Resource-view-only user can list global demand. |
| getRoleCapacityGaps | canViewForecast **or** canViewDemandAnalytics; internal forecast | Organization-wide result with either flag. |
| getFutureOverallocation | canViewForecast **or** canViewCapacity; internal forecast | Point snapshot; global people. |
| getProjectReleaseRisk | canViewForecast **or** canViewCapacity; internal forecast | Global project metrics. |
| getCandidatesForRequest | canViewResources **or** canProposeCandidates; internal scorer | No authorization of requestId or candidate scope. |
| getPerson360 | canViewResources; public Resource/Performance/Skill reads | Arbitrary person and KPI summary; no Performance gate. |
| searchWorkforce | canViewResources; global active IDs + Insights | Global KPI-bearing results and counts. |
| getTeamLead360 | canViewResources; Insights using caller | Uses caller's teams, so supplied teamLeadId cannot select another TL; input is ignored. Project-team KPI privacy still fails. |
| getManagement360 | canViewForecast **or** canViewCapacity; Insights | Global Performance aggregates and placeholder metrics. |
| getManagementAttention | canViewForecast **or** canViewResources; Management 360 | Global Performance attention counts rather than persona-scoped Attention. |
| getSkillIntelligence | canViewResources; global Skill public reads | Cross-team people/counts; availableOnly ignored. |

No generic SQL/query-evaluation tool was found. All tool handlers inspected are read-only for assignments, releases, requests, scores, reviews, approvals, and skills. The chat endpoint does write AIInteraction and AuditLog records, as expected. This read-only claim is verified by source trace, not by a live provider test.

Security controls actually present: signed-session authentication, 2,000-character question limit, per-process 10/minute limiter, five provider iterations, per-provider-request abort timeout (default 30 seconds), low configured temperature, production rejection of mock, API-key presence check, tool-name trace and successful token counters, general user-facing failure response.

Missing/partial controls: unrestricted conversationHistory roles/content; no total request/history budget; no runtime JSON-schema validation of tool arguments; no maximum total tool-call count; no whole-turn or tool timeout; local-only rate counters with no cleanup; unrestricted model responses can be accepted without a successful tool retrieval. The system prompt says to use only authorized tools and ignore instructions in tool output, but no enforcement prevents invented internal facts or forged client-supplied system/assistant history. Input/output tokens are counts, not secrets; no explicit API-key logging was found. Questions are stored as raw text, with no redaction or retention mechanism. Failed tool calls can be logged as SUCCESS; provider failures lose the already-consumed question body and tool trace.

Provider support is one OpenAI-compatible HTTP serializer for all provider labels. Without a configured compatibility gateway/base URL, choosing another provider still defaults to the OpenAI URL. Anthropic's health metadata conflicts with the compatibility table. Live provider compatibility was not verified. The local mock calls unregistered `getFutureBench` for “available in 30 days” and does not reliably narrate tool results. Page context only contributes a projectId to context; handlers do not use it to constrain results.

## Database

Schema strengths: a single User, stable Project IDs, enforced foreign keys for most core links, unique username/email/projectCode/skill name/code, unique UserSkill and request-skill pairs, score uniqueness per user/week, unique approval step ordering, and numerous single-column indexes.

Risks include Project→assignment/request cascades; Role→KPI/template cascades combined with User.roleId SET NULL; optional reviewPeriod without immutable historical metadata; no candidate/request-user uniqueness or allocation idempotency key; no database constraint enforcing team belongs to project; no nonnegative allocation/date-order/headcount constraints; currentApproverId and several createdBy/updatedBy/evidence actor IDs are scalar integers without foreign keys. There is no uniqueness enforcing one active template/effective interval per role or preventing overlapping review periods. Database defaults permit 0% assignment placeholders that may be inconsistent with mutation expectations.

Likely index candidates include `(targetUserId,status,isoWeek)` for latest approved scores, `(status,plannedReleaseDate)` for release sweeps, and `(projectTeamId,status)` for team workloads. Existing single-column/FK indexes should not be called “no indexing.” No EXPLAIN or production-size plan was executed, so index recommendations remain workload hypotheses.

No migrations or database connection were run for data validation. Thus actual orphan counts, deployed schema parity, existing credentials, and effective DB grants are unverified. The absence of source-level audit deletes does not prove database-enforced append-only storage.

## Transactions

| Workflow | Actual atomicity |
|---|---|
| Weekly submission | One nested upsert is atomic for that write; hierarchy/KPI reads precede it, and audits/notifications follow it. It is still semantically destructive to prior revisions. |
| Approval/rejection | Step and score writes use a transaction; authorization/status reads happen before it and updates lack expected-state predicates. |
| KPI batch editing | Uses a transaction for supplied KPI updates after role membership validation. |
| Template activation | No workflow found to audit. |
| Candidate allocation/fulfillment | Assignment creation, candidate status, reconciliation, and logs are separate writes. |
| Team Release All | One updateMany for selected assignments; selection and audit are separate. |
| Due-release processing | Select, updateMany, and per-row logs are separate; cancellation/date-change races are possible. |
| Bulk assign | Per-user partial success with errors; no all-or-nothing promise should be made. |
| Bulk transfer | Releases old row before creating replacement; no transaction. Currently unwired. |
| Imports | Sequential partial writes; skill catalog can be created before user-skill validation fails. |

## Concurrency

Realistic risks identified in source, without executing destructive races against the database:

- Two allocations can both pass a start-date capacity check and jointly exceed the limit without confirmation.
- A candidate can be allocated twice sequentially, so concurrency is not even necessary for duplicate fulfillment; two requests can also race past headcount.
- Approve/reject or approve/resubmit can pass prechecks on the same review, then overwrite each other's step/score state; no compare-and-set/version guard.
- Cron can release an assignment after its release was canceled or moved because its final update selects only old IDs.
- Two initial-admin setup requests with distinct usernames can both see an empty User table and create root accounts.
- Concurrent hierarchy changes can both pass cycle checks and create a cycle; `getAllDescendants` has no visited set to terminate on corrupted cycles.
- Template activation collision is currently untestable because activation is unimplemented; future activation will need interval/uniqueness control.

## Imports / Exports

Import actions check their broad relevant capability. They are not connected to a reachable import UI in the inspected route tree; production exposure of unused Server Actions is not assumed. Employee import assigns a fixed shared password and active status by default, with no forced-change/invitation flow. Skill import can create catalog entries using only canManageResourceSkills, bypassing the separately defined catalog permission when that action is exposed.

Parsing splits physical lines before quote processing, drops escaped double quotes, and silently tolerates malformed row lengths/header collisions. Human references resolve via first partial-name match; warnings are collected locally but often never copied into returned warnings. Assignment import has no duplicate detection or interval-aware over-allocation check. Invalid skill creation outside the row try/catch can abort after prior rows have committed. File type/row count/size limits are absent at this application layer, although Next's default 1 MB Server Action limit supplies a framework bound.

The two live Performance CSV routes enforce legacy hierarchy scope, including its overbroad isAdmin behavior. Both CSV formatters escape separators/quotes but fail to neutralize spreadsheet formulas and bare carriage returns. User-editable names and comments can reach exports. Results are loaded and assembled in memory without streaming/pagination. Resource exporters and cross-module export guarantees are not operationally verified because no wired endpoint exists.

## Audit / Notifications

Representative assign, release, request, score submit/approve/reject, password reset, and settings paths call logAudit. However, StaffRole/KPI mutation and project-team creation/update do not log; employee acknowledgment and self-profile changes also omit entries. The logger catches and suppresses DB failure, and writes are not in the domain transaction. Audit is best-effort rather than a guaranteed append-only operational trail.

Notifications correspond to real score/release/request events, but bulk release does not call individual notifications; automatically approved submission sends no SCORE_APPROVED event; Resource call sites often skip even the in-app notification if email is missing. Role/event switches gate email while in-app writes always proceed. Reminders explicitly re-notify on every invocation and have no deduplication. They use currentIsoWeek and fixed three-day stale thresholds, ignoring ReviewPeriod deadlines/frequency. Resource request notifications/redirects point to a nonexistent `/resources/requests/[id]` route.

## Performance

No latency claims were reproduced against live data. The prior 50–200 ms figures have no supporting benchmark harness in the inspected material.

Public Resource capacity and release methods issue two queries per user sequentially. Performance summaries fetch all approved score items, slice to 12 afterward, and separately fetch warning policy/recent scores. Management calls both team Performance and warnings, repeating warning work. Cross-module analytics serializes Resource → Performance → skills per user and only filters/paginates, if at all, after work is done; currently there is no pagination. Team Lead 360 performs per-user skill queries and per-member array filtering. Calibration loads every approved score without a period bound. Nav adds at least seven domain queries to every authenticated page and authentication is repeated by page/actions.

Board and forecast loaders use useful batched relations, but some fetch whole organizations and multiple forecast tools each recompute the same full dataset. These are plausible scale bottlenecks, not measured latency failures.

## Test Quality

The suite has 207 real passing test invocations across 17 files. There is useful mathematical coverage: allocation thresholds, date effectiveness, weighted score math, skill matching, capacity overlap, ISO-week behavior, forecasting snapshots, and warning transitions. Those passing tests should be retained.

However, **49/207 tests read source files and assert strings**. All ten “historical integrity” tests are schema-text checks. The “all public contracts enforce permissions” test only asserts that `getPerformanceSummary` appears in source. An “AI Tool Security” test checks names/descriptions rather than required capabilities. Module independence checks importing a file, not operating with an unavailable module. Future Project expandability checks for an ID declaration anywhere in the schema.

No checked-in tests invoke `executeAITool`, `submitWeeklyScore`, approval actions, `allocateCandidate`, import workflows, or CSV parsing. Global Prisma mocks remove database constraints and transaction behavior. No live integration, browser persona, concurrency, or provider contract suite was found. The claim that all six personas and end-to-end journeys were tested is unsupported.

Independent probes transpiled the actual selected TypeScript modules in memory, mocking only dependencies needed to avoid DB/email/provider effects. They confirmed privacy gate failures, replayed candidate allocation, zero KPI loss, ignored project/proficiency filters, fulfilled demand counted open, CSV corruption/formula emission, and retrospective allocation loss. These are reproducible unit-level observations, not claims of live HTTP or MySQL penetration testing. Probe source/results: `/tmp/xone-codex-audit/probes.cjs` and `probes.json`.

## Security

Positive controls: bcrypt at 12 rounds, HMAC-SHA256 session verification, seven-day session expiry, HttpOnly/SameSite=Lax and production Secure cookie, per-request active/suspended checks, authenticated server actions, parameterized Prisma APIs, secret-gated cron routes, React-rendered text, and image type/size allowlists. No raw SQL/eval/shell execution sink or dangerous HTML renderer was found in application source searched. Uploaded images are stored in DB rather than user-selected filesystem paths; MIME contents are not deeply validated.

The installed Next.js guides were consulted at `node_modules/next/dist/docs/01-app/02-guides/data-security.md` and `.../03-api-reference/05-config/01-next-config-js/serverActions.md`. They confirm direct Server Action POST calls need their own authorization and default same-origin Origin/Host checks. No override disabling those checks was found. The AI JSON route has no explicit Origin check; no cross-site cookie/CSRF exploit was demonstrated, so it is not reported as a confirmed bypass.

Primary security blockers are authorization/IDOR, privilege escalation, historical mutation, AI scope, and CSV formula injection. Login has no throttling. Password reset does not revoke signed sessions. Bootstrap is unprotected beyond checking an empty database. Detailed findings follow.

Credential scan: no embedded production API key or private key was found in the searched application/schema/seed files. `resourceImport.ts:98` contains a fixed onboarding password, which is not a demo-only seed. An ignored local `scripts/import-users.ts:29` also contains a temporary credential literal; its value and employee data are deliberately not reproduced. `.gitignore` excludes that script and `.env`; no tracked env file was found. This is not proof that Git history, external systems, or ignored local files are secret-free. The Resource seed is labeled local/demo but has no environment guard and deletes existing Resource records using DATABASE_URL; it was not executed.

## Future Module Compatibility

“PASS” here means a reusable reference foundation exists; it does not certify an unbuilt module.

| Future module | Status | Reason |
|---|---|---|
| HR | **RISK** | User.id is reusable. Organizational history, employment periods, authorization boundaries, and qualification verification require work. Role currently mixes organization and Performance policy. |
| Project Management | **RISK** | Existing Project.id can support milestones/RAID/deliverables/status reports/change requests without replacing assignment FKs. Shared write ownership, retention/cascades, and public IDs/scope must be resolved. |
| Engineering | **RISK** | User/Project/Skill reusable, but engineering teams vs project teams need defined ownership; self-reported skills and unprotected DTOs are unsuitable as trusted competence evidence. |
| Finance | **RISK** | References are available, but mutable/retrospectively lost allocations are unsuitable as audited cost history; no rates/currency/cost period boundaries yet. |
| Sales | **RISK** | Project handoff is feasible. Current project write service is Resource-internal; public contract is read-only and has no client/opportunity identity or handoff contract. |
| Documents | **PASS** | Stable User/Project/Department reference IDs can support a separate document model. Future document ACL/version/retention design remains necessary; no existing document implementation is implied. |
| Timesheets | **RISK** | Stable User/Project references are suitable, but assignment temporal semantics/history and public allocation contracts need correction before validation or billing uses them. |

No future module inherently requires replacing User.id or Project.id. Conversely, “all can be added without architectural changes” is not justified.

## Documentation Accuracy

The five requested documents were read as claims. This table classifies `docs/XONE_V1_CAPABILITIES.md` against actual production code and the observed checks.

| Claim | Classification | Basis |
|---|---|---|
| Core identity/authentication/department/manager hierarchy | **VERIFIED** | Real models and actions; separate security findings still apply. |
| Staff Role shared organizational concept | **PARTIAL** | Shared Role reference exists; mixed Performance/security ownership. |
| Configurable granular Admin Roles | **PARTIAL** | 34 schema capabilities, editor only handles eight. |
| Append-only audit trail | **PARTIAL** | Create-only application helper; best-effort and missing important events. |
| Notifications and cron infrastructure | **VERIFIED** | Real implementations; duplicate/lifecycle limitations documented here. |
| Weighted manager scoring/multi-step approval/acknowledgment | **VERIFIED** | Live workflows, with overwrite/concurrency defects. |
| Versioned/effective-dated KPI templates | **NOT IMPLEMENTED** | Schema without operational workflow. |
| Flexible cycles/manual review-period lifecycle | **NOT IMPLEMENTED** | Weekly-only production flow; no manual period management found. |
| Structured comments and KPI evidence support | **NOT IMPLEMENTED** | Columns/models without application workflows. |
| MANUAL/HYBRID/SYSTEM architecture | **PARTIAL** | Enums exist; no automatic/type-specific execution. |
| Performance history/trends/calibration/360 | **PARTIAL** | Real views; scope, snapshots, zero values, and period controls deficient. |
| Lightweight projects/teams/assignments | **VERIFIED** | Real UI/action/service paths. |
| Centralized date-based allocation | **MISLEADING** | Central helper exists alongside materially divergent implementations. |
| Derived Bench, partial/full/overallocation | **VERIFIED** | Core math behaves correctly for basic current-date boundaries. |
| Scheduled release | **PARTIAL** | Effective math and cron exist; lifecycle/history gaps. |
| Requests and deterministic matching formula | **PARTIAL** | Formula verified; fulfillment/authorization/validation unsafe. |
| Skills matrix and skill catalog | **VERIFIED** | Real implementation; number of populated skills not DB-verified. |
| Forecasts/future Bench/conflicts/project risk/demand tracking | **PARTIAL** | Snapshot implementations; misses intermediate conflicts and lifecycle gaps. |
| Bulk assign/release/transfer | **PARTIAL** | Team Release All wired; general bulk/transfer service-only. |
| CSV imports | **PARTIAL** | Orphan action/service paths, parser/default-credential defects. |
| Resource CSV exports | **NOT IMPLEMENTED** as user-facing capability | Formatting helpers have no production caller/endpoint. |
| Cross-module filters and breakdowns | **PARTIAL** | Several filters ignored and breakdowns uncomputed. |
| Permission-aware columns/intersection | **MISLEADING** | Resource-scoped users receive KPI rows/counts. |
| Time windows/custom dates/sorting/pagination | **NOT IMPLEMENTED** in cross-module UI | No controls/logic found there. Separate forecast horizon selection exists. |
| Permission-safe Analytics exports | **NOT IMPLEMENTED** | No export path to verify. |
| 17 unique AI tools/duplicate detection | **VERIFIED** | Actual registry count and validation. |
| Five supported providers | **PARTIAL** | One compatibility transport plus mock, no live contract verification. |
| AI permission and row-scope enforcement | **MISLEADING** | Blanket Resource scope, OR gates, missing canUseAI gates. |
| AI interaction logging | **PARTIAL** | Successful counters/names persisted; failed tool status/trace incomplete. |
| AI rate limiting, call limits, timeout | **PARTIAL** | Per-process limiter, iteration limit, per-fetch timeout only. |
| AI prompt injection protection | **MISLEADING** | Prompt instructions plus unvalidated client history, no enforceable guarantee. |
| Production fail-closed mock exclusion | **VERIFIED** | Production route health gate rejects mock. |
| Contextual AI | **PARTIAL** | Client sends context; service does not use it to scope tools. |
| Employee own-data / TL team-data / RM no auto-Performance | **MISLEADING** | Multiple concrete counterexamples. |
| 40+ distinct capabilities | **MISLEADING** | 34 AdminRole capability flags counted. |
| Public contract function counts | **VERIFIED** | 5 / 6 / 3 / 3. |
| Future module extension via references | **PARTIAL** | Stable keys are useful; boundary/history work remains. |
| No template admin UI, attention persistence, saved filters | **VERIFIED** | These limitations are accurately disclosed. |
| Local-only deployment/provider not configured | **PARTIAL / NOT FULLY VERIFIED** | No deployment/provider was inspected; source and docs alone cannot prove runtime environment. |

Additional claims in `.xone/OPENCODE_RESULT.md` are contradicted: no permission leakage, complete historical integrity, all generalized cycle workflows, no duplicate dashboards, global search, loading/error states on every page, verified exports, and no High/Critical risks. The old Resource home remains a separate route; new 360/Attention/Analytics routes are not integrated into primary navigation. Only five loading files and no route error boundaries were found. Claimed timing, seed scenarios, six-persona regression, and end-to-end journeys lack corresponding executable evidence.

## Findings

Severity follows the requested definitions. Evidence is source-confirmed unless an isolated probe is expressly cited; database races and HTTP exploits were not executed. Repeated symptoms are grouped by root cause where possible.

### XA-01 — Organization-wide Attention exposed to employees

- **ID:** XA-01
- **Severity:** CRITICAL
- **Area:** Permissions / Attention
- **Finding:** Any authenticated user can retrieve Resource alerts, other users' Performance warning identifiers, and global demand counts.
- **Evidence:** [src/app/attention/page.tsx:9](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/attention/page.tsx:9>) obtains all active IDs. [src/lib/insights/attentionCentre.ts:48](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/attentionCentre.ts:48>), `:71`, `:117`, and `:150` consume that scope without capability/ownership checks. The employee probe returned `perf-review-triggered-999` and `resource-overallocated-999` for caller 1 with no admin role, plus global demand alerts. Warning items expose the subject ID in their URL even though the warning title omits a name.
- **Impact:** The lowest privilege persona can discover confidential warning state and organizational staffing problems; denied detail links do not undo the disclosure.
- **Recommended remediation:** Derive authorized Resource, Performance, and Demand scopes independently from the authenticated actor, and filter before counts or items are assembled. Test empty capabilities and unrelated users/teams through the page and service.

### XA-02 — Resource and generic Admin access disclose Performance

- **ID:** XA-02
- **Severity:** CRITICAL
- **Area:** Performance privacy / Analytics / RBAC
- **Finding:** Resource permissions authorize Performance views; arbitrary Admin Roles also confer global legacy Performance access.
- **Evidence:** [src/app/resources/\[userId\]/page.tsx:32](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/resources/[userId]/page.tsx:32>) and [src/app/performance/360/\[userId\]/page.tsx:27](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/performance/360/[userId]/page.tsx:27>) allow any canViewResources caller to choose any user ID and load KPI data/history. [src/app/analytics/workforce-performance/page.tsx:22](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/analytics/workforce-performance/page.tsx:22>) uses all active IDs. [src/lib/insights/teamLead360.ts:82](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/teamLead360.ts:82>) loads project-team members' Performance without intersecting reporting scope. [src/app/admin/resource-demand/\[requestId\]/page.tsx:59](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/resource-demand/[requestId]/page.tsx:59>) computes every candidate warning with applicability forced true. [src/app/admin/users/actions.ts:191](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/actions.ts:191>) sets isAdmin for any Admin Role; [src/lib/hierarchy.ts:65](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/hierarchy.ts:65>) grants that flag every user, including CSV export scope. Calibration uses canViewAuditLog or isAdmin at [src/app/performance/calibration/page.tsx:8](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/performance/calibration/page.tsx:8>).
- **Impact:** Resource managers and limited administrators can obtain individual scores, warnings, review history, and, through legacy reports, comments that their Resource/Core function should not authorize. Project TLs can see Performance for people outside their reporting tree.
- **Recommended remediation:** Establish explicit Performance read/detail/export scope independent of AdminRole presence and Resource scope. Apply the intersection at service entry, including aggregate and export paths. Keep generic isAdmin out of domain authorization.

### XA-03 — AI scope checks and capability gates are ineffective

- **ID:** XA-03
- **Severity:** HIGH
- **Area:** AI authorization / IDOR
- **Finding:** AI grants every Resource viewer access to arbitrary resources and several global tools; AI-specific capabilities are unused.
- **Evidence:** [src/lib/ai/toolRegistry.ts:25](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/toolRegistry.ts:25>) uses `some`; `:451` grants any target user when canViewResources is true; `:327` explicitly requests every active user. `:275` allows Person360 with only canViewResources; `:376` allows ManagementAttention with that same capability. [src/app/api/ai/chat/route.ts:65](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/api/ai/chat/route.ts:65>) authenticates without checking canUseAI. Executed executor probe returned another user's 42% KPI and warning; a canViewCapacity-only probe passed Management360. All handlers and their gates are enumerated above.
- **Impact:** AI is an alternate global data-access route; prompt wording cannot restore missing server authorization. A user denied AI in configuration can still consume provider requests.
- **Recommended remediation:** Enforce canUseAI/domain gates, explicit all/any capability semantics, actor-derived row scopes, request/project ownership where policy requires, and the Performance boundary. Validate tool arguments and expose only permitted tool definitions.

### XA-04 — Password-reset delegation permits root account takeover

- **ID:** XA-04
- **Severity:** HIGH
- **Area:** Privilege escalation
- **Finding:** A limited administrator with canResetPasswords can choose a Super Admin's ID and replace its password.
- **Evidence:** [src/app/admin/users/actions.ts:275](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/actions.ts:275>) checks only reset capability and user existence, then writes passwordHash at `:289`. It has no protected-target, privilege-level, or Super Admin check. [src/app/admin/users/page.tsx](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/page.tsx>) makes password-reset administration available independently of admin-role management.
- **Impact:** Delegating password helpdesk duties effectively delegates unrestricted platform access, defeating the stated separation from canManageAdminRoles.
- **Recommended remediation:** Protect equal/higher privilege accounts and Super Admin reset separately; require an explicit elevated recovery policy and session revocation.

### XA-05 — Deleting a staff role can create a Super Admin

- **ID:** XA-05
- **Severity:** HIGH
- **Area:** Identity / Database / Privilege escalation
- **Finding:** An inactive staff administrator becomes roleless when its Role is deleted; reactivation then grants root privileges.
- **Evidence:** [src/app/admin/roles/actions.ts:61](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/roles/actions.ts:61>) blocks deletion only for active users. [prisma/migrations/20260805171411_init/migration.sql:140](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/migrations/20260805171411_init/migration.sql:140>) defines User.roleId ON DELETE SET NULL. [src/lib/auth.ts:109](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/auth.ts:109>) identifies Super Admin solely as isAdmin plus null roleId. [src/app/admin/users/actions.ts:337](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/actions.ts:337>) reactivates without revalidating role/admin invariants. An isolated call to the real isSuperAdmin helper changes false→true when the role ID is nulled.
- **Impact:** Routine role cleanup can silently elevate a dormant limited-admin account. An actor controlling role deletion/reactivation can exploit this without canManageAdminRoles.
- **Recommended remediation:** Represent root privilege explicitly rather than infer it from missing organizational data. Prevent deleting roles still referenced by any account, and validate dormant-account reactivation.

### XA-06 — Claimed Performance maturation is schema-only

- **ID:** XA-06
- **Severity:** HIGH
- **Area:** Performance functionality
- **Finding:** Versioned templates/effective dates, review-period lifecycle/frequencies, structured review comments, and evidence are not operationally implemented.
- **Evidence:** Models at [prisma/schema.prisma:302](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/schema.prisma:302>), `:336`, `:376`, `:407` exist, but repository searches find no production workflow callers. [src/app/team/\[userId\]/actions.ts:18](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/team/[userId]/actions.ts:18>) reads current role KPIs. [src/lib/scoring.ts:29](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/scoring.ts:29>) selects currentIsoWeek and its write omits templateVersion/reviewPeriod/structured fields. [prisma/schema.prisma:440](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/schema.prisma:440>) remains unique by target/week.
- **Impact:** Monthly/quarterly/annual cycles and v1→v2 template historical guarantees cannot be relied upon; this exceeds the disclosed lack of an administration UI or automation.
- **Recommended remediation:** Implement and test the complete period/template state machine and immutable review binding, or explicitly narrow the product to weekly role-KPI scoring. Treat SYSTEM/HYBRID as planned architecture until execution exists.

### XA-07 — Resubmission overwrites approved reviews and decisions

- **ID:** XA-07
- **Severity:** HIGH
- **Area:** Performance historical integrity
- **Finding:** A current manager can submit again for a target's current week regardless of existing approval status; old items and decisions are destroyed.
- **Evidence:** [src/app/team/\[userId\]/actions.ts:13](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/team/[userId]/actions.ts:13>) checks current direct-report ownership only. [src/lib/scoring.ts:53](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/scoring.ts:53>) upserts by target/week; `:66` overwrites scorer/status/comment, clears rejection/acknowledgment, and `:78` deletes all ScoreItems/ApprovalSteps. The isolated submission probe captured precisely that unrestricted update shape.
- **Impact:** Approved or acknowledged history can be replaced, including after a role/manager change. `revision++` is a counter, not preserved revisions; evidence attached to deleted items cascades away.
- **Recommended remediation:** Lock finalized reviews, permit explicit transitions with expected version/status, and preserve immutable revisions, evidence, and approval decisions. Bind resubmission to the original applicable template/period policy.

### XA-08 — Historical organizational meaning uses current master data

- **ID:** XA-08
- **Severity:** HIGH
- **Area:** History / StaffRole / Hierarchy
- **Finding:** Reviews lack role, department, and manager-as-of snapshots; old Performance is displayed and authorized through present organization data.
- **Evidence:** [prisma/schema.prisma:393](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/schema.prisma:393>) has scorer/target IDs but no organizational snapshots. [src/lib/performance/public.ts:95](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/performance/public.ts:95>) joins current role/department; `:66` uses current role warning applicability. [src/lib/dashboard.ts:35](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/dashboard.ts:35>) and [src/app/performance/calibration/page.tsx:12](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/performance/calibration/page.tsx:12>) also use current users/roles. Hierarchy scope is based on current reportsTo; resubmission uses a freshly built approval chain.
- **Impact:** Department/role changes reclassify old results, and new managers inherit old-history visibility without an explicit historical policy. Old approval IDs alone do not preserve complete review meaning.
- **Recommended remediation:** Record immutable organizational and policy/template context on each review and define current-vs-historical access rules. Test role, department, manager, and policy changes on finalized reviews.

### XA-09 — Candidate fulfillment is replayable, mismatched, and non-atomic

- **ID:** XA-09
- **Severity:** HIGH
- **Area:** Demand / Transactions / Concurrency
- **Finding:** allocateCandidate accepts an unrelated requestId, ignores existing candidate/request state and remaining headcount, and can repeatedly create assignments.
- **Evidence:** [src/lib/resourceCandidates.ts:96](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceCandidates.ts:96>) loads candidate with its request, builds project/team from that relation, but `:114` links the assignment to caller-supplied requestId. No status/idempotency/headcount/capacity check precedes `:103`; candidate update/reconciliation are separate. [src/app/resources/requests/actions.ts:204](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/resources/requests/actions.ts:204>) accepts both IDs. Probe allocating the same already-ALLOCATED candidate from canceled request 10 twice with requestId 20 produced two assignment writes, both for project 5 and linked to request 20. `resourceRequests.ts:184` counts all assignment rows, irrespective of canceled/duplicate validity.
- **Impact:** Overfulfillment, wrong-project traceability, rejected/canceled request resurrection, duplicate allocation, or assignments without matching candidate status after a partial failure.
- **Recommended remediation:** Derive request from candidate, reject terminal states, enforce uniqueness/idempotency and remaining demand, recheck capacity, and commit allocation/candidate/request updates in one guarded transaction.

### XA-10 — Assignment/release inputs do not enforce core invariants

- **ID:** XA-10
- **Severity:** HIGH
- **Area:** Allocation validation
- **Finding:** Server mutation paths accept negative allocations, inconsistent project/team pairs, inactive users, and invalid lifecycle/date combinations.
- **Evidence:** [src/app/admin/projects/\[projectId\]/actions.ts:35](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/projects/[projectId]/actions.ts:35>) checks truthiness rather than allocation bounds; `:62` edits without bounds or overallocation confirmation. [src/lib/resourceAssignments.ts:48](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceAssignments.ts:48>) persists supplied FKs independently. [src/lib/resourceReleases.ts:13](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceReleases.ts:13>) overwrites status/dates without inspecting current state/start date; `:50` can set ACTIVE on an already released assignment without clearing actualReleaseDate. Candidate proposal action similarly lacks numeric/date-range checks. The DB has independent FKs but no same-project team constraint or CHECK constraints.
- **Impact:** Negative capacity distorts staffing metrics, cross-project team links distort scope, and released assignments can acquire contradictory states. Editing can bypass the creation confirmation rule.
- **Recommended remediation:** Centralize validated command DTOs and lifecycle guards; enforce integer bounds, valid ordered dates, active/eligible resource, project/team consistency, and full-interval allocation checks across every entry point.

### XA-11 — TL request scope can be bypassed and proposal confirmation is broken

- **ID:** XA-11
- **Severity:** HIGH
- **Area:** Resource demand authorization / Workflow
- **Finding:** A Team Lead can omit projectTeamId and create demand for any project; an owned team ID can be paired with a different project ID. Overallocated proposal confirmation never actually creates a candidate.
- **Evidence:** [src/app/resources/requests/actions.ts:40](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/resources/requests/actions.ts:40>) verifies TL ownership only inside `if (projectTeamId)` and selects only teamLeadUserId, not projectId. [src/lib/resourceCandidates.ts:50](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceCandidates.ts:50>) returns before insertion whenever overallocated; action `:189` skips the confirmation redirect if confirmed=true but never retries with an override or checks candidate existence.
- **Impact:** Team-scoped demand is not enforced server-side. Users can receive `proposed=1` despite no proposal being saved. Direct arbitrary allocation does require canAssignResources; TL allocation bypass through that action was not found.
- **Recommended remediation:** Require a valid authorized project/team context for TL commands and validate the relationship. Make confirmation part of a validated service command, and only return success after an actual candidate write.

### XA-12 — Management summaries contain fabricated or incorrect metrics

- **ID:** XA-12
- **Severity:** HIGH
- **Area:** Management / Performance correctness
- **Finding:** Several visible management metrics are hardcoded defaults; zero Performance scores vanish and closed demand is counted open.
- **Evidence:** [src/lib/insights/management360.ts:116](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/management360.ts:116>) increments department/role resource counts but leaves capacities/KPI null/zero; `:140` sets all TL comparison values to zero; `:173` fully/partially allocated and `:184` missing reviews are hardcoded. Upcoming releases uses project-risk count at `:177`. [src/lib/performance/public.ts:82](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/performance/public.ts:82>) converts 0 to null; aggregate `if (score)` tests omit 0. [src/lib/resourceRequests.ts:224](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceRequests.ts:224>) includes FULFILLED requests and `:243` increments openRequests for each. Probes returned null for a genuine zero score and openRequests=1 for one fulfilled request.
- **Impact:** Executive screens/AI provide falsely reassuring capacity/review numbers and inflated KPI averages or demand urgency.
- **Recommended remediation:** Compute metrics from authoritative scoped data, distinguish unavailable/unimplemented from zero, count unique resources/releases correctly, preserve zero, and exclude terminal demand from open counts.

### XA-13 — Team Lead 360 duplicates and miscalculates allocation

- **ID:** XA-13
- **Severity:** HIGH
- **Area:** Resource composition / Date semantics
- **Finding:** Team Lead allocation ignores effective dates and non-team assignments; pending reviews is a constant zero.
- **Evidence:** [src/lib/insights/teamLead360.ts:73](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/teamLead360.ts:73>) selects status-only team assignments, `:101` sums percentages directly, and `:205` returns pendingReviews=0. Future PLANNED assignments and expired RELEASE_SCHEDULED rows are included, while the same person's work on other teams is omitted.
- **Impact:** TLs can see a person as free who is busy elsewhere, or busy before a future start. Team view disagrees with Resource 360/central allocation and may miss overloads or reviews.
- **Recommended remediation:** Reuse authorized per-person allocation and pending-review public services at a shared effective instant; distinguish team-contributed allocation from total organizational allocation.

### XA-14 — Analytics/search silently ignore advertised filters

- **ID:** XA-14
- **Severity:** MEDIUM
- **Area:** Analytics / Search
- **Finding:** Project and several time/team filters are ignored, proficiency may match the wrong skill, and public/AI availability filters do not work.
- **Evidence:** [src/lib/insights/crossModuleAnalytics.ts:158](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/crossModuleAnalytics.ts:158>) explicitly skips projectIds; `:183` applies proficiency to any skill. Several interface fields have no executable references. [src/app/analytics/workforce-performance/page.tsx:27](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/analytics/workforce-performance/page.tsx:27>) never maps declared skillId/projectId. [src/lib/ai/toolRegistry.ts:328](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/toolRegistry.ts:328>) ignores skill/projectName; [src/lib/resourceCandidateScoring.ts:119](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceCandidateScoring.ts:119>) declares availableOnly/projectId/minExperience without applying them; [src/lib/skill/public.ts:64](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/skill/public.ts:64>) declares availableOnly without applying it. Probe requested project 999 + Expert Java and returned a different project with Beginner Java and Expert Python.
- **Impact:** Staffing/analytics answers look filtered but contain unsuitable results. Breakdown averages remain null and pagination/sorting are absent.
- **Recommended remediation:** Reject unsupported filters, carry stable IDs in DTOs, apply combined conditions to the same skill, and implement/filter before pagination and export. Test every advertised input through its actual caller.

### XA-15 — Forecast and attention calculations drift from allocation truth

- **ID:** XA-15
- **Severity:** MEDIUM
- **Area:** Forecasting / Capacity
- **Finding:** Point snapshots miss interim conflicts; departmental free capacity nets away other people's overload; release-to-Bench and project loss ignore replacement assignments.
- **Evidence:** [src/lib/resourceForecast.ts:211](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceForecast.ts:211>) tests only horizonDate; `:485` computes max(0, total capacity minus allocations) instead of summing each person's free capacity. `:251` project risk sums current outgoing allocations without incoming replacements. [src/lib/insights/attentionCentre.ts:95](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/attentionCentre.ts:95>) subtracts one current release rather than querying future state. `resourceForecastServer.ts:80` ignores demand requiredUntilDate. Probes showed a conflict inside a 30-day window absent at its endpoint and departmental free capacity 50 when person-level free capacity is 100 (one person 150%, another 0%).
- **Impact:** Operational forecast conclusions may miss overloads, falsely predict Bench, or exaggerate/understate gaps.
- **Recommended remediation:** Specify snapshot vs horizon semantics, sample interval event boundaries, share the central allocation calculation, account for incoming work and request end dates, and label gross outgoing capacity separately from net project risk.

### XA-16 — Released assignments lose historical effectiveness

- **ID:** XA-16
- **Severity:** MEDIUM
- **Area:** Resource history / Dates
- **Finding:** RELEASED status excludes the row even for dates before release; cron records processing day instead of each effective release date and misses ACTIVE rows with planned ends.
- **Evidence:** [src/lib/resourceAllocationMath.ts:29](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceAllocationMath.ts:29>) rejects RELEASED before date checks; duplicates in capacity/forecast do the same. [src/lib/resourceReleases.ts:181](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceReleases.ts:181>) selects only RELEASE_SCHEDULED and `:192` assigns one current day to all due rows. [src/lib/resource/public.ts:247](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resource/public.ts:247>) history end uses actualReleaseDate alone. Candidate/import creates ACTIVE assignments with plannedReleaseDate. Probe returned 0 for a 100% historical assignment released after the queried day.
- **Impact:** Historical utilization changes after release processing, late cron runs misstate end dates, and expired records can remain active-looking/absent from released-history UI.
- **Recommended remediation:** Separate lifecycle status from historical date effectiveness, retain effective end dates, process all applicable planned ends consistently, and test past-date queries before/after release and delayed cron.

### XA-17 — Precheck/write races allow inconsistent decisions

- **ID:** XA-17
- **Severity:** MEDIUM
- **Area:** Concurrency
- **Finding:** Transaction wrappers do not protect the preconditions read before them.
- **Evidence:** [src/app/approvals/\[scoreId\]/actions.ts:22](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/approvals/[scoreId]/actions.ts:22>) reads pending status/current approver outside the write transaction at `:38`; updates select by ID only. Rejection mirrors this. [src/lib/resourceAssignments.ts:84](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceAssignments.ts:84>) checks capacity before separate creation. [src/lib/resourceReleases.ts:179](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceReleases.ts:179>) selects due IDs before updating by ID only. Hierarchy cycle prevention reads before `user.update`.
- **Impact:** Approve/reject/resubmit races can produce contradictory state or duplicate notifications; release cancellation can be undone by cron; concurrent allocations bypass confirmation. No live race was run.
- **Recommended remediation:** Use expected-state/version predicates and verify affected counts, appropriate transactional locking/isolation, idempotency, and retry handling. Serialize per-resource capacity decisions where confirmation is a required invariant.

### XA-18 — Bulk transfer can strand resources after partial failure

- **ID:** XA-18
- **Severity:** MEDIUM
- **Area:** Bulk workflows / Latent functionality
- **Finding:** The unwired transfer service releases a source immediately before creating a replacement, without a transaction or validated timing.
- **Evidence:** [src/lib/resourceBulk.ts:113](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceBulk.ts:113>) updates source to RELEASED with now, then creates destination at `:121` using potentially future targetStartDate and the old planned end. No production caller was found.
- **Impact:** When connected, a failed insert leaves no current assignment; a future transfer creates a gap immediately, and old planned ends can predate the destination start. BulkAssign is explicitly partial and also permits duplicates in supplied IDs.
- **Recommended remediation:** Validate target lifecycle/intervals and use atomic per-transfer commands with scheduled effective transitions. Define and surface partial batch semantics before exposing the feature.

### XA-19 — CSV exports execute attacker-controlled spreadsheet formulas

- **ID:** XA-19
- **Severity:** HIGH
- **Area:** Export security
- **Finding:** Both CSV formatters preserve formula-leading cells; live Performance exports include user-controlled names/comments.
- **Evidence:** [src/lib/csv.ts:1](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/csv.ts:1>) and [src/lib/resourceExport.ts:4](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceExport.ts:4>) escape quotes/separators only. [src/app/reports/csv/route.ts:17](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/reports/csv/route.ts:17>) exports names/comments; [src/app/reports/csv/\[userId\]/route.ts:38](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/reports/csv/[userId]/route.ts:38>) exports KPI/comment text. [src/app/profile/actions.ts:19](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/profile/actions.ts:19>) lets a user change their name. Probe emitted `Name\r\n=1+1` without neutralization.
- **Impact:** Opening an exported file in spreadsheet software can interpret supplied content as a formula. Impact depends on the spreadsheet and its protections; remote command execution was not demonstrated.
- **Recommended remediation:** Neutralize formula prefixes and control characters for all untrusted cells, including headers, with a documented spreadsheet-safe export policy; add carriage-return handling and regression fixtures.

### XA-20 — Employee import uses one fixed active-account password

- **ID:** XA-20
- **Severity:** HIGH
- **Area:** Credentials / Latent import functionality
- **Finding:** Employee import hashes the same source-literal password for every new account and usually activates it immediately.
- **Evidence:** [src/lib/resourceImport.ts:98](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceImport.ts:98>) contains the shared password literal and `:108` defaults active. [src/app/admin/import/actions.ts:10](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/import/actions.ts:10>) wraps it with canManageUsers, but no production UI/caller was found. No forced password change or invitation model exists. The credential value is omitted here.
- **Impact:** Accounts created through this service are predictable to anyone with the source/default knowledge. It is application onboarding code, not a local-only demo credential; present HTTP reachability of the unused action is not asserted.
- **Recommended remediation:** Use expiring one-time invitations or randomized per-account secrets with a required activation/reset step. Audit accounts already imported before enabling this workflow.

### XA-21 — Import parsing, partial writes, and skill permissions are unsafe

- **ID:** XA-21
- **Severity:** MEDIUM
- **Area:** Imports / Data quality
- **Finding:** CSV parsing corrupts valid quoted data; ambiguous reference resolution and partial mutations are poorly reported; skill import can create catalog entries with the weaker user-skill permission.
- **Evidence:** [src/lib/resourceImport.ts:377](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceImport.ts:377>) splits lines before parsing; `:402` toggles quotes instead of decoding escaped quotes. Probes turned one multiline row into two and removed embedded quotes. `:70`, `:78`, `:86`, and `:327` use first partial matches. `:252` sums allocations without dates. `:329` creates a skill before remaining validation/outside the row catch; caller at [src/app/admin/import/actions.ts:83](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/import/actions.ts:83>) requires only canManageResourceSkills. Several local warnings arrays are never returned. Assignment duplicates are not detected.
- **Impact:** Wrong organizational/skill references, silently damaged fields, partial batches, misleading results, and catalog mutation beyond the intended capability.
- **Recommended remediation:** Use a tested CSV parser, validate the entire row before writes, resolve exact stable keys, preserve all warnings, define per-row transaction/partial-commit semantics, enforce catalog permission, and add row/file limits and idempotency.

### XA-22 — Tests provide false assurance on security and history

- **ID:** XA-22
- **Severity:** HIGH
- **Area:** Test quality / Release evidence
- **Finding:** Named regression tests do not exercise the guarantees they claim to establish.
- **Evidence:** [src/lib/__tests__/finalRegression.test.ts:64](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/__tests__/finalRegression.test.ts:64>) checks a function-name string for “all public contracts enforce permissions.” All ten tests in [src/lib/performance/__tests__/historicalIntegrity.test.ts](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/performance/__tests__/historicalIntegrity.test.ts>) inspect schema text. The independent AST count found 49 source-text tests out of 207. [src/lib/ai/__tests__/setup.ts:5](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/__tests__/setup.ts:5>) mocks Prisma globally. No checked-in test invokes the relevant workflow/authorization executor names listed in Test Quality.
- **Impact:** The green suite coexists with demonstrated privacy, historical, fulfillment, and parsing failures. It cannot support six-persona or end-to-end maturity assertions.
- **Recommended remediation:** Add behavior tests at authorized entry points, realistic database-backed transaction/history tests, negative persona and aggregate/export cases, and provider protocol tests. Keep textual architectural checks but label them accurately.

### XA-23 — Public contracts do not enforce module encapsulation or authorization

- **ID:** XA-23
- **Severity:** MEDIUM
- **Area:** Architecture / Public services
- **Finding:** All four public services accept IDs without actor authorization, and consumers bypass their limited contracts.
- **Evidence:** [src/lib/performance/public.ts:58](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/performance/public.ts:58>), [src/lib/resource/public.ts:71](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resource/public.ts:71>), [src/lib/skill/public.ts:43](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/skill/public.ts:43>), [src/lib/project/public.ts:41](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/project/public.ts:41>) query directly without authentication. [src/lib/ai/toolRegistry.ts:85](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/toolRegistry.ts:85>), `:151`, `:188` use raw cross-domain queries. [src/lib/insights/teamLead360.ts:73](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/teamLead360.ts:73>)/`:126` query Resource/Skills internals and `attentionCentre.ts:183` queries Performance approvals. ResourceAssignmentRef omits projectId at `resource/public.ts:37`.
- **Impact:** Public-contract descriptions suggest a security boundary that does not exist; every new consumer must reconstruct policy and calculation rules, causing current leaks and future coupling.
- **Recommended remediation:** Introduce actor-scoped contracts with stable identifiers and bounded batch operations, define ownership of Project/Skills explicitly, and enforce allowed imports in lint/build checks. Internal trusted helpers may remain, but must not be labeled authorized APIs.

### XA-24 — AI hardening is limited to prompt text and per-call controls

- **ID:** XA-24
- **Severity:** MEDIUM
- **Area:** AI security / Hallucination / Availability
- **Finding:** Clients can supply arbitrary message roles/history, internal answers need no tool retrieval, and limits do not bound total work.
- **Evidence:** [src/app/api/ai/chat/route.ts:97](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/api/ai/chat/route.ts:97>) forwards supplied roles/content after the system prompt; `:117` accepts tool-free content. `:106` limits five iterations while `:124` executes every tool in each response. [src/lib/ai/provider.ts:86](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/provider.ts:86>) times each fetch only. [src/lib/ai/rateLimit.ts:3](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/rateLimit.ts:3>) stores counters in an unpruned process-local Map. Interaction status is always SUCCESS at chat `:157` even if tool results failed; failure logging rereads consumed body at `:194`.
- **Impact:** Forged history/prompt injection can affect answers; fabricated internal facts can be returned; distributed requests and slow/unbounded tools exceed advertised protection. Failure observability is incomplete.
- **Recommended remediation:** Validate history roles/size and tool arguments, require retrieval/provenance for internal facts, bound total tool calls/output/tokens/wall time, use shared production rate storage, and persist accurate per-tool outcomes and failure traces with retention/redaction rules.

### XA-25 — Provider and mock capability claims exceed implementation

- **ID:** XA-25
- **Severity:** MEDIUM
- **Area:** AI functionality
- **Finding:** Provider labels share one protocol without provider-specific verification; mock references an obsolete tool and does not reliably answer from returned facts.
- **Evidence:** [src/lib/ai/provider.ts:169](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/ai/provider.ts:169>) maps OpenAI/Anthropic/LongCat/Gemini to the same serializer; `:62` defaults all to the OpenAI endpoint. Health compatibility at `:229` excludes Anthropic while the table at `:252` says it supports tools. Mock at `:151` calls unregistered getFutureBench, confirmed by probe. Mock operates on the last message's text, including tool output, which can cause another keyword tool call instead of a final answer. `toolRegistry.ts:353` ignores requested teamLeadId; `:399` ignores availableOnly.
- **Impact:** Advertised demo/provider/context workflows may fail or answer different questions than requested. No production provider was called to validate compatibility.
- **Recommended remediation:** Register only supported tool names, implement deterministic mock responses to tool messages, validate provider protocol/base URL configurations, test multi-tool response round trips, and align advertised inputs with actual behavior.

### XA-26 — Persona configuration cannot express the advertised capability model

- **ID:** XA-26
- **Severity:** MEDIUM
- **Area:** Administration / RBAC
- **Finding:** Resource/AI capabilities exist in schema but cannot be set through the Admin Role editor; admin-layout access and Performance authorization are entangled.
- **Evidence:** [prisma/schema.prisma:135](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/schema.prisma:135>) contains 34 capability booleans. [src/app/admin/admin-roles/actions.ts:13](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/admin-roles/actions.ts:13>) and its page expose only eight Core flags. [src/app/admin/layout.tsx:4](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/layout.tsx:4>) requires isAdmin; [src/app/admin/users/actions.ts:193](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/actions.ts:193>) makes any assigned Admin Role set isAdmin=true. [src/lib/auth.ts:17](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/auth.ts:17>) has no Performance capabilities.
- **Impact:** Advertised RM/TL/Performance Manager personas cannot be safely provisioned entirely through normal UI. Setting flags externally does not solve cross-domain privilege coupling.
- **Recommended remediation:** Define independent module roles/capabilities and configure all supported flags through validated administration. Gate admin subareas by capability instead of a global flag where delegation is intended.

### XA-27 — Important mutations lack a reliable audit trail

- **ID:** XA-27
- **Severity:** MEDIUM
- **Area:** Auditability
- **Finding:** Audits are optional after-effects and several authoritative mutations never emit them.
- **Evidence:** [src/lib/auditLog.ts:13](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/auditLog.ts:13>) catches failures at `:23`. [src/app/admin/roles/actions.ts](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/roles/actions.ts>) has no logAudit calls for roles/KPIs; [src/app/admin/projects/actions.ts:135](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/projects/actions.ts:135>)/`:154` team mutations lack logs; [src/app/me/actions.ts:18](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/me/actions.ts:18>) acknowledgment lacks a log. Domain writes and audit inserts are not transactional. No template audit workflow exists because templates are unused.
- **Impact:** Sensitive state can change without a durable corresponding event, despite append-only/audit-regression claims.
- **Recommended remediation:** Establish required audit events with before/after/version IDs and durable transactional outbox/audit persistence for sensitive commands; distinguish best-effort telemetry from authoritative audit.

### XA-28 — Notifications/reminders remain weekly and non-idempotent

- **ID:** XA-28
- **Severity:** MEDIUM
- **Area:** Notifications / Review cycles
- **Finding:** Reminder frequency/deadlines ignore ReviewPeriod, repeated sweeps duplicate notifications, and some event paths omit expected in-app events.
- **Evidence:** [src/lib/reminders.ts:22](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/reminders.ts:22>) uses currentIsoWeek and fixed stale constants at `:6`; its comment explicitly re-notifies on each run. [src/lib/email.ts:63](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/email.ts:63>) writes in-app before event/role email gates. [src/lib/scoring.ts:91](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/scoring.ts:91>) only notifies when approval chain exists. [src/lib/resourceReleases.ts:36](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceReleases.ts:36>) and `resourceCandidates.ts:78` gate the entire notify call on email; bulk release has only audit.
- **Impact:** Users can receive duplicate/stale reminders, nonweekly reviews cannot be reminded correctly, and users without email miss Resource notifications that should be in-app.
- **Recommended remediation:** Derive due events from period/lifecycle configuration, deduplicate by event/subject/recipient/window, and separate in-app delivery eligibility from email availability.

### XA-29 — Composition scales through serial N+1 queries

- **ID:** XA-29
- **Severity:** MEDIUM
- **Area:** Performance / Availability
- **Finding:** Key combined views perform repeated per-user reads and unbounded history loading.
- **Evidence:** [src/lib/resource/public.ts:187](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resource/public.ts:187>) and `:219` loop through two-query context loads; [src/lib/performance/public.ts:101](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/performance/public.ts:101>) loops Performance and warnings; [src/lib/dashboard.ts:84](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/dashboard.ts:84>) reads all approved ScoreItems before slicing. [src/lib/insights/crossModuleAnalytics.ts:145](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/crossModuleAnalytics.ts:145>) serializes several reads for each user; `management360.ts:90` loads warnings twice through separate pathways; `teamLead360.ts:126` queries skills inside the loop. Calibration and CSV routes load all history. [src/components/Nav.tsx:31](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/components/Nav.tsx:31>) adds cross-domain queries per page.
- **Impact:** Latency/load grow with workforce and history; AI timeout excludes database/tool time. Prior latency claims cannot be generalized.
- **Recommended remediation:** Use authorized batch DTOs, bounded DB queries and aggregation, consistent per-request snapshots/caching, pagination/streaming, and representative performance/query-count tests before claiming timings.

### XA-30 — Database retention and invariants are weak for future modules

- **ID:** XA-30
- **Severity:** MEDIUM
- **Area:** Database architecture
- **Finding:** Cascades can erase staffing history and several application invariants lack database enforcement.
- **Evidence:** [prisma/schema.prisma:668](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/schema.prisma:668>)/`:715` cascade Project deletion into assignments/requests; `:339` deletes templates with Role. `:420` currentApproverId lacks a relation. `:632`/`:633`, `:387`, `:800`/`:801` store actor IDs without FKs. ResourceRequestCandidate at `:761` has no business uniqueness; assignment project/team are independent FKs. `(roleId,version)` does not prevent multiple active/effectively overlapping templates.
- **Impact:** Future project administration, integrations, or scripts can remove historical records or create contradictory references despite valid individual foreign keys. No current project-delete HTTP path was found, so cascade risk is latent rather than demonstrated web deletion.
- **Recommended remediation:** Define archival/retention ownership, restrict deletion of referenced history, add appropriate actor/membership/business constraints, and validate template/review intervals transactionally. Measure composite indexes against real queries.

### XA-31 — Authentication lifecycle lacks throttling and revocation

- **ID:** XA-31
- **Severity:** MEDIUM
- **Area:** Authentication / Bootstrap
- **Finding:** Login is unthrottled, password resets leave signed sessions valid, and first-admin setup is an unguarded check-then-create operation.
- **Evidence:** [src/app/login/actions.ts:12](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/login/actions.ts:12>) has no limiter; setup at `:38` reads user count before hashing/creating. [src/lib/session.ts:37](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/session.ts:37>) payload contains only userId/issuedAt and verification does not check a session version/password-change timestamp. Reset writes only passwordHash. [src/lib/hierarchy.ts:44](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/hierarchy.ts:44>) descendant traversal lacks a visited set for corrupted cycles.
- **Impact:** Online guessing is unbounded at the application layer; previously stolen sessions survive resets; concurrent empty-database setup can create multiple roots. Existing active/suspended checks do terminate access while those flags are set.
- **Recommended remediation:** Add distributed login limits, revocable/session-versioned credentials, an explicit atomic bootstrap mechanism, and cycle-safe traversal. No live guessing/bootstrap race was attempted.

### XA-32 — Claimed module failure isolation is not achieved

- **ID:** XA-32
- **Severity:** MEDIUM
- **Area:** Reliability / Composition
- **Finding:** Shared navigation depends on Resource and Performance tables on every authenticated page, while composition failures are silently converted to healthy-looking empty metrics.
- **Evidence:** [src/components/Nav.tsx:31](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/components/Nav.tsx:31>) performs one Promise.all containing Performance counts and a Resource assignment count; no per-domain recovery exists. [src/lib/insights/management360.ts:90](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/insights/management360.ts:90>) catches failures as zero/empty, and `attentionCentre.ts:113`/`:177` silently skips failures. Module-independence tests only import exports with mocked Prisma.
- **Impact:** A Resource schema/service failure can prevent Performance rendering; other failures suppress warnings or look like no problems. This contradicts the completed failure-isolation checklist.
- **Recommended remediation:** Separate optional module dependencies at shared layout boundaries and return explicit unavailable/partial states with monitoring; exercise actual failure injection, not import-only tests.

### XA-33 — The claimed clean quality gate is false

- **ID:** XA-33
- **Severity:** MEDIUM
- **Area:** Quality gates
- **Finding:** Current lint fails, while documentation claims zero errors; test type-checking is partly excluded and broad lint suppressions weaken the gate.
- **Evidence:** Observed `npm run lint` exit 1 with 104 errors and 67 warnings; log preserved in `/tmp/xone-codex-audit/lint.log`. `tsconfig.json` excludes __tests__ directories. `no-explicit-any` is disabled in several public/composition/AI/import files. Successful alternate build output lists 50 routes, not 46.
- **Impact:** The completion checklist is not reproducible as written, and passing compilation/tests cannot be substituted for clean lint or behavioral safety.
- **Recommended remediation:** Correct violations, type-check tests deliberately, narrow suppressions, and publish machine-generated gate results from the exact audited revision/environment. No lint fixes were applied in this audit.

### XA-34 — Dead/unwired features and broken navigation overstate completeness

- **ID:** XA-34
- **Severity:** LOW
- **Area:** Technical debt / UX / Documentation
- **Finding:** Several claimed features have no production callers; request navigation points to a nonexistent route, and new modules are absent from primary navigation.
- **Evidence:** No callers found for [src/lib/resourceBulk.ts](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/lib/resourceBulk.ts>), `resourceNotes.ts`, `resourceExport.ts`, import action exports, or lead-time calculation beyond tests/re-export. [src/app/resources/requests/actions.ts:70](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/resources/requests/actions.ts:70>) redirects to `/resources/requests/[id]`, which has no page; the actual detail route is `/admin/resource-demand/[requestId]`. [src/components/Nav.tsx](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/components/Nav.tsx>) has no Attention, TeamLead360, Management360, Calibration, or workforce-performance entry. Separate `/admin/resource-management` and `/admin/management-360` dashboards remain.
- **Impact:** Normal user journeys are incomplete; service existence is mistaken for finished functionality. Imported/transfer/note safety must be fixed before connecting those surfaces.
- **Recommended remediation:** Explicitly scope or complete each user-facing workflow, repair authorized detail navigation, consolidate navigation/dashboard intent, and remove genuinely unused code after behavior is covered.

### XA-35 — Upload/error-state UX does not match implementation

- **ID:** XA-35
- **Severity:** LOW
- **Area:** UX / Hardening
- **Finding:** Image handlers advertise 5 MB but default Server Action requests are limited to 1 MB; “all pages” loading/error-state claims are unsupported.
- **Evidence:** [src/app/profile/actions.ts:8](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/profile/actions.ts:8>), [src/app/comments/actions.ts:8](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/comments/actions.ts:8>), and [src/app/admin/users/actions.ts:11](</Users/raheel/Desktop/C Workspace/kpi-scorecard/src/app/admin/users/actions.ts:11>) use 5 MB limits. `next.config.ts` does not override bodySizeLimit; the installed Next guide documents a 1 MB default including multipart overhead. Only five loading.tsx files and no error.tsx route boundaries were found. Skill update actions also stringify missing category/proficiency as the literal `undefined`, rather than omitting an optional field.
- **Impact:** Valid-looking uploads can fail before application validation; failures lack consistent recovery, and partial skill updates can error unexpectedly.
- **Recommended remediation:** Align request/UI limits, validate optional fields without stringifying absence, and provide scoped loading/error states for actual journeys. A full browser/accessibility audit remains outstanding.

### XA-36 — Demo seeding is destructive without an environment guard

- **ID:** XA-36
- **Severity:** MEDIUM
- **Area:** Operational safety / Seed tooling
- **Finding:** The script labeled local Resource seed deletes existing assignments, requests, projects, and skills using the configured database without checking environment or database identity.
- **Evidence:** [prisma/seed-resource-management.ts:111](</Users/raheel/Desktop/C Workspace/kpi-scorecard/prisma/seed-resource-management.ts:111>) enters main and `:114` begins unconditional deleteMany calls. It checks whether enough users exist only after deleting data and recreating projects/skills at `:153`. No NODE_ENV/local database guard was found. It randomly assigns existing users as TLs and does not create the documented 50 users or complete persona/review-frequency seed scenarios.
- **Impact:** Running the documented seed against a populated/shared database destroys operational Resource history, and seed presence does not substantiate claimed regression coverage. The script was not run.
- **Recommended remediation:** Restrict demo seeds to an explicit disposable database with a deliberate destructive flag, verify preconditions before deleting, and make test fixtures deterministic and representative.

## Critical Findings

**2 Critical:** XA-01 (employee Attention disclosure) and XA-02 (Resource/Admin→Performance disclosure). These are release blockers for use with confidential organizational data.

## High Findings

**14 High:** XA-03, XA-04, XA-05, XA-06, XA-07, XA-08, XA-09, XA-10, XA-11, XA-12, XA-13, XA-19, XA-20, XA-22. These cover AI authorization, root password takeover, accidental root creation, unimplemented Performance maturation, approved-review overwrite, missing organizational history, unsafe fulfillment, invalid assignment lifecycle, TL demand scope, false management metrics, TL allocation drift, CSV injection, shared import credentials, and inadequate behavioral release evidence.

## Medium Findings

**18 Medium:** XA-14, XA-15, XA-16, XA-17, XA-18, XA-21, XA-23, XA-24, XA-25, XA-26, XA-27, XA-28, XA-29, XA-30, XA-31, XA-32, XA-33, XA-36. These address silent filters, forecast/history drift, race/partial-write risks, import quality, boundaries, AI hardening/functionality, role provisioning, audit/reminders, scaling, schema, authentication lifecycle, failure isolation, reproducible gates, and unsafe demo seeding.

## Low Findings

**2 Low:** XA-34 and XA-35. These are cleanup/journey/hardening work, separate from the privacy and integrity blockers. Total findings: **36 = 2 Critical + 14 High + 18 Medium + 2 Low**.

## Technical Debt

- **LOW, XA-34:** Orphan bulk/notes/export/import/lead-time implementations, unused project public contracts, and duplicate Resource/Management dashboards. Do not delete domain behavior merely because a newer screen exists; determine intended ownership first.
- **MEDIUM, XA-23/XA-29:** Mixed domain query ownership, serial pseudo-batch services, loose any/string DTOs, repeated policy reads, and unbounded histories.
- **MEDIUM, XA-15/XA-16:** Repeated assignment-effectiveness algorithms across central math, capacity, forecast, search, imports, board, and TL composition. Shared semantics need one executable source.
- **LOW, XA-34/XA-35:** Incomplete navigation, missing error states, obsolete “weekly” metadata/text, wrong Resource360 “View Full Performance” link to the viewer's `/me`, and display details such as capacity conflict dates sliced to one character.
- **INFO:** No resolved local circular dependencies or duplicate person/project identity models were detected. Larger components/services are maintainability concentrations, not independently proven bugs.

## Capabilities Claimed But Not Fully Verified

The following were deliberately not promoted to verified behavior merely because a schema, exported function, or report checkbox exists:

1. Live MySQL migrations, data integrity/orphan counts, transaction isolation, database grants, and real concurrency behavior. No connection, migration, seed, or operational mutation was performed.
2. Actual six-persona browser journeys, upload behavior, accessibility, responsive rendering, and action reachability of orphan import functions. Source gates were inspected; isolated probes do not replace browser/HTTP tests.
3. Live provider behavior for OpenAI/Anthropic/LongCat/Gemini, token/billing accuracy, distributed rate enforcement, deployment, and production secrets. No organization data was sent to a provider.
4. Template activation, nonweekly review cycles, structured comment/evidence workflows. These are specifically **not implemented in production paths**, not merely untested.
5. Operational bulk transfer/assign, notes, Resource exports, cross-module exports, and import UI. Implementation fragments are present but no complete user-facing path was found.
6. Claimed latency figures, realistic load, large CSV handling, and index plans. Static complexity risks are not measurements.
7. Comprehensive proof of no secret exposure, no permission bypass, or safe future module integration. This targeted audit found concrete defects; it cannot prove an absence of additional defects.

Coverage of the requested audit is reflected throughout: identity/StaffRole/Project/Skill/public contracts in Architecture; Performance and history scenarios in Performance Domain; allocation/date/demand/matching/forecast in Resource Management; all persona/analytics/Attention/AI boundaries in their sections; database/workflows/races/imports/exports/audit/reminders/scaling/tests/security/credentials in their sections; future compatibility and documentation classifications explicitly tabulated. No requested implementation fixes were made.

## Final Recommendation

Do not accept the “XONE V1 KPI + RESOURCE PLATFORM MATURE” claim and do not use this version as an authoritative operational platform with confidential Performance data.

First close the demonstrated privacy and privilege-escalation paths across pages, services, exports, Attention, and AI. Next enforce immutable review history and transactional/idempotent staffing workflows, correct misleading management metrics, and either implement the claimed Performance maturation or narrow the advertised scope. Add behavior-driven persona, history, date-boundary, failure, and concurrency tests before relying on the green unit suite. Restore clean lint and verify the intended production build/runtime in an unrestricted deployment-like environment.

The single User identity, stable Project key, shared Skills, weighted scoring, and basic allocation math provide a viable base for this work. They do not offset the current authorization and integrity blockers. Re-audit a fixed, identifiable revision with database-backed and browser evidence before changing the verdict.

Audit complete. No fixes implemented.
