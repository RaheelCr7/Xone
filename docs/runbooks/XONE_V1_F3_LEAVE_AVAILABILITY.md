# XONE V1 — F3 Leave & Availability

Date: 2026-09-25. Scope: F3 only. F4 was not started. **Production was not touched** (no deploy, no production DB access, no production migration).

## 1. Overall Result

Leave is a first-class, approved-by-the-direct-manager workflow with a single availability contract. Availability is derived from APPROVED leave only and is layered over Resource data without ever changing an assignment. All gates are green (section 27), 41 unit tests and 19 real-MySQL tests were added, five mutation checks confirm the key guards are load-bearing, and the six personas were validated in a real browser against a disposable database.

## 2. Baseline (before F3)

| Item | Value |
|---|---|
| Unit tests | 506 |
| Real-MySQL tests | 10 (F2) |
| F1 reconciliation | 52/52 |
| TypeScript / Test TypeScript / Prisma / ESLint / Turbopack / Webpack | all clean |

## 3. Domain Model

Migration `20260928090000_f3_leave_availability` (additive):

- `LeaveType` (code, name, active, paid, displayOrder) — seeded with ANNUAL, SICK, CASUAL, UNPAID (unpaid), OTHER.
- `LeaveRequest` — requester, type (`onDelete: Restrict`), `startDate`/`endDate`, `startPortion`/`endPortion`, `reason`, `status`, approver snapshot (`approverId`, `approverSource`), submit/decision/cancel timestamps and actors, `decisionComment`. Indexes on `(userId,status)`, `(approverId,status)`, `(status,startDate,endDate)`, `(leaveTypeId)`.
- Enums `LeaveStatus` (PENDING/APPROVED/REJECTED/CANCELLED) and `LeavePortion` (FULL_DAY/FIRST_HALF/SECOND_HALF).
- `AdminRole.canViewAllLeave`, `AdminRole.canManageLeaveTypes` (added to `CAPABILITY_KEYS`, so the Admin Role editor picks them up automatically).

## 4. Leave Types

`/admin/leave-types` (capability `canManageLeaveTypes`, Super Admin bypass): create, edit, activate/deactivate. Deactivated types disappear from new requests but stay on existing ones. Code/name unique, validated server-side. Create / update / activate / deactivate each write an operational audit row in the same transaction.

## 5. State Machine

`PENDING→APPROVED`, `PENDING→REJECTED`, `PENDING→CANCELLED`, `APPROVED→CANCELLED`. REJECTED and CANCELLED are terminal; APPROVED cannot become REJECTED or PENDING. Enforced by `assertLeaveTransition` (pure) and by guarded `updateMany` on the expected status inside a Serializable transaction with a per-row `SELECT … FOR UPDATE`.

## 6. Date / Half-Day Semantics

Dates are calendar days (00:00 UTC), start and end both inclusive; end < start is rejected; a request may not span more than 366 days; a request whose end date has already passed cannot be submitted (no broad retroactive mechanism). `startPortion` applies to the first day, `endPortion` to the last, middle days are full; a single-day request normalizes to one portion. Each day is two halves; two requests overlap only when they share a half on some day, so "morning" and "afternoon" of the same day coexist. All of this lives in `src/lib/leave/leaveRules.ts` (pure, no Prisma). "Today" is derived once, in the server's local timezone.

## 7. Approval Ownership

`src/lib/leave/approverCore.ts` (pure): the approver is the requester's **direct organizational manager** (`reportsTo`), never a project Team Lead. If that manager is missing, inactive or suspended, the single active user whose staff role is top-of-hierarchy is used (no names hard-coded). Otherwise the submission **fails closed** with an actionable message (no active manager and no approver / more than one top-level approver). A person can never be their own approver (a top-level user with no manager cannot submit; a manager who reports to themselves is skipped). Only the snapshot approver may decide.

## 8. Historical Snapshot

`approverId` and `approverSource` (DIRECT_MANAGER | TOP_OF_HIERARCHY) are stored at submission. Real-DB test: after the employee's manager changes, the new manager cannot decide the submitted request and the old approver still can; the next submission routes to the new manager.

## 9. Availability Contract

`src/lib/leave/availability.ts`: `resolveUserAvailability(userId, date)` / `resolveUserAvailabilities(userIds, date)` (batch) return `AVAILABLE | PARTIAL | ON_LEAVE | INACTIVE`, the deciding approved leave (type, portion) and the next approved leave. Approved full day → ON_LEAVE; approved half day → PARTIAL; two complementary approved halves → ON_LEAVE; pending/rejected/cancelled never matter; inactive users → INACTIVE (their historical leave stays visible). `listApprovedLeave` and `findApprovedLeaveOverlap` serve range questions. Nothing here reads or writes assignments.

## 10. Resource Integration

`src/lib/leave/resourceOverlay.ts` produces `{ status, upcoming }` per person (upcoming = approved leave starting within 14 days). It exposes **no leave type and no reason**. Used by: Allocation Board (new Leave column), Resource Overview (On leave today / Partially available today / Leave starting in 14 days), Team Lead 360 (Leave column), Forecast overlay, candidate matching.

## 11. Bench / Shared Behavior

Bench and Shared remain assignment-derived. Real-DB and unit tests prove: a Bench person on approved leave is still BENCH (with an "On leave" indicator); a Shared person (50%+50%) on approved leave is still Shared, keeps 100% allocation, and the assignment rows are byte-identical before/after approval. Leave is not Bench.

## 12. Candidate / Forecast Behavior

- Candidate matching: `ScoredCandidate.leaveConflicts` lists approved leave inside the requested window (dates only). Score, availability, and ordering are unchanged (test asserts equality with and without leave; mutation M4 proved it).
- Forecast: `leaveOverlay` lists approved leave inside the horizon as an overlay; capacity metrics are not reduced.
- Assignment creation: after a successful assignment, approved leave overlapping the window is surfaced as a notice ("The assignment was created as requested"); it never blocks and never edits the assignment.

## 13. My Leave

`/leave`: My Availability card (currently available / on leave today / partially available / next approved leave), request form (leave type, from/to, first/last day portion, optional reason), request list with status, approver, decision comment, and Cancel (pending, or approved leave that has not fully passed). All validation is server-side.

## 14. Approval UI

`/leave/approvals`: waiting-for-you queue with the reason visible to the approver, Approve, Reject (comment required), recently decided list. The nav shows "Leave Approvals" with a badge only for people who have waiting requests.

## 14a. Leave recorded on someone's behalf (added 2026-12-09)

Migration `20261209120000_admin_assign_leave` (additive): `Role.canManageLeave` / `AdminRole.canManageLeave` (default false, in `CAPABILITY_KEYS` under the Leave area as "Record leave for others") and a seeded `MATERNITY` ("Maternity Leave", paid, no yearly allowance) leave type.

`/leave/manage/[userId]` (Super Admin always; otherwise `canManageLeave`, and only for people inside the actor's leave visibility from `getLeaveScope`) is reached from the "Record leave" button on the Resource 360 page and on the admin employee page. `recordLeaveForUser` creates the request directly as APPROVED (`approverSource = LEAVE_MANAGER`, the actor as approver and decider), so no approval workflow runs and availability drops at once everywhere approved leave is read. Past dates are allowed (leave is often recorded after it has started); the same overlap, working-day, 366-day and allowance rules as a request still apply. Audit `LEAVE_RECORDED` (ADMIN, target = the employee, no note text); the employee gets a `LEAVE_DECIDED` notification. A leave manager may also cancel another person's pending or approved leave that has not fully passed (`LEAVE_CANCELLED`, ADMIN category, the employee is notified). A leave manager cannot record their own leave this way (My Leave remains the route); a Super Admin can.

## 15. TL / DM / Resource Manager / Management Visibility

`src/lib/leave/visibility.ts` (`getLeaveScope`): organization-wide = Super Admin, `canViewAllLeave`, `canViewAllResources`, or top-of-hierarchy role; Team Lead = resources they own through F1 assignment ownership (snapshot Team Lead, falling back to the active project team lead for legacy rows), visibility only; Development Manager = resources on projects they manage, read-only; everyone sees themselves; approvers additionally see requests routed to them. `/leave/team` provides a list with date range, project, department, leave type and status filters; others' leave is limited to APPROVED and PENDING.

## 16. Privacy

The free-text reason is returned only to the requester and the approver (`canReadLeaveReason`, applied once in `leaveQueries.toRow`); decision comments only to requester/approver. No reason in audit details, notifications, Resource views, Forecast, Attention, or AI. Leave **type** (e.g. "Sick") is visible in the authorized team/org list and to the approver; Resource surfaces and AI carry dates and portion only. No medical fields exist. Mutation M3 (leaking the reason) is caught by 2 tests.

## 17. Notifications

New events `LEAVE_REQUESTED` (→ approver, with link), `LEAVE_DECIDED` (→ employee), `LEAVE_CANCELLED` (→ approver, only when the cancelled leave was approved). Subjects name the employee and type only, never the reason. In-app rows are written idempotently; email follows the existing best-effort `notify` path and never breaks the action (verified: SMTP auth failures in the browser run did not fail any leave action). No scheduler.

## 18. Attention

Only actionable items: leave requests waiting for the viewer's decision (one WARNING per request starting within 3 days; the rest collapse into one INFO). "Someone is on leave" is deliberately not an attention item.

## 19. AI

Four read-only tools with `canUseAI`: `getLeaveToday`, `getPersonAvailability`, `getUnavailableNextWeek`, `getMyUpcomingLeave`. They call the authorized public contract (`src/lib/leave/public.ts`), never raw tables; they are self-authorizing (visibility scope), refuse unauthorized targets, only resolve names within the viewer's scope, and return neither reason nor leave type. No AI tool can submit, approve, reject or cancel leave. Existing tool-count assertions updated 17 → 21.

## 20. Audit

`LEAVE_SUBMITTED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_CANCELLED`, `LEAVE_TYPE_CREATED/UPDATED/ACTIVATED/DEACTIVATED`, written with `writeOperationalAudit(tx, …)` inside the mutation transaction; labels added to the audit-log page. Real-DB test: a failing audit rolls back both submission and approval. Mutation M5 (audit outside the transaction) is caught by 3 tests.

## 21. Migration

Additive only. Verified on `xone_f3_verify`, a clone of `xone_f2_verify` (74 F1 assignments, 4 F2 reviews with ownership snapshots): after `migrate deploy`, `CHECKSUM TABLE` is identical for all 29 pre-existing tables except `AdminRole` (two new columns, expected); `LeaveRequest`/`LeaveType` added; WeeklyScore 4 (all with F2 snapshots) and assignments 74 unchanged; `prisma migrate diff --exit-code` = 0 (no drift); 5 default leave types present. Also applied to the **local demo DB** `kpi_scorecard` (local only, same as F2) so the running local app keeps working. Production is not migrated.

## 22. Unit / Behavioral Tests

| File | Tests |
|---|---|
| `leave/leaveRules.test.ts` (dates, half days, availability, state machine, approver, reason rule) | 20 |
| `f3LeaveBehavior.test.ts` (privacy, authorization, AI, Attention) | 14 |
| `f3ResourceComposition.test.ts` (candidate score invariance, Board Bench/Shared, overlay) | 6 |
| `p3cPersonaNavigation.test.ts` (leave routes, capability gating) | +1 |
| **Before → After** | **506 → 547 (+41)** |

## 23. Real MySQL Verification

`npm run test:db` on disposable `xone_f3_dbtest` (guard now accepts `xone_f2_*`/`xone_f3_*`): **10 → 29 (+19)**. Scenarios: submit + approval with snapshot/audit/notification; only the snapshot approver can decide (project Team Lead, requester, other managers, HOD, DM all refused); reject requires a reason and terminal states never reopen; manager change after submission; fallback to the single top-level user and no self-approval; ambiguous top level fails closed; server validation (dates, inactive type, inactive requester, past dates); audit failure rolls back; cancelling approved leave; leave-type capability/uniqueness/audit; overlap matrix incl. half days; **concurrent overlapping submissions (3 racers → exactly 1)**; **approve vs reject race (exactly 1 wins, 1 audit)**; **approve vs cancel race (5 iterations, always ends CANCELLED)**; availability semantics; leave never changes assignments; Bench/Shared unaffected; assignment-window overlap; TL/DM/outsider scope. Mutation checks (each caught): M1 remove overlap check (3 fail), M2 anyone may decide (2+2 fail), M3 reason leak (2 fail), M4 leave changes candidate score (1 fail), M5 audit outside tx (3 fail). Originals restored.

## 24. Browser Validation

Real browser against disposable `xone_f3_browser` (clone of the repo on port 3013; fixture password supplied through `XONE_FIXTURE_PASSWORD`; SMTP disabled after the first run). Findings:

- **Employee**: My Availability shows "Partially available today: away in the afternoon"; server rejected an overlapping request and an end-before-start request; a first-half request coexisted with the approved second half; the employee sees only their own leave on `/leave/team`; `/admin/leave-types` redirects away.
- **Manager**: sees the approval queue with reasons; reject without a comment refused; approve and reject-with-reason succeeded; decided items list without comments leaking elsewhere.
- **Team Lead**: `/leave/team` shows only owned resources (not the unassigned bench person, not the rejected request), no reasons, no approve controls; Team Lead 360 Leave column shows On leave / Available.
- **Development Manager**: sees project resources' leave, no reasons; project filter narrows correctly.
- **Resource Manager**: Allocation Board shows Bench + On leave (still Bench), Fully Allocated + On leave, Shared + On leave; Overview shows on-leave-today 3, upcoming 1; Forecast overlay lists leave and states it does not reduce capacity; assigning a person with approved leave succeeded and surfaced the notice.
- **Management**: org-wide list (including the unassigned bench person) with no reasons; audit log shows Leave approved/rejected, no reasons.
- **Leave admin**: toggling a type deactivated it and audited it.
- Console clean; no reason text found in any non-requester/approver page.

Two copy defects found and fixed during validation ("… leave leave" duplication; half-day counted as "on leave today"). Not browser-exercised: candidate leave-conflict badge and live Attention items (both covered by unit tests only).

## 25. F1 Regression

`scripts/f1-verify-db.ts` on a clone of `xone_f1_verify` migrated through F2 and F3: **52/52**. F1 source files (`effectiveContext*`, `resourceTransfers`) unchanged; all 87 F1 unit tests (9 files) pass in the 547.

## 26. F2 Regression

The 10 F2 real-MySQL scenarios pass unchanged inside the 29; all 53 F2 unit tests (4 files) pass; `scoring`, `performance/*` untouched. Scoring ownership does not read leave.

## 27. Quality Gates

| Gate | Result |
|---|---|
| `npx tsc --noEmit --incremental false` (TypeScript) | clean |
| `npx tsc -p tsconfig.test.json --noEmit` (Test TypeScript) | clean |
| `npx prisma validate` (Prisma) | valid |
| `npm run lint` (ESLint) | clean |
| `npm test` | 58 files, 547 passed |
| `npm run test:db` | 2 files, 29 passed |
| `npm run build` (Turbopack) | exit 0; `/leave`, `/leave/approvals`, `/leave/team`, `/admin/leave-types` built |
| `npm run build -- --webpack` (Webpack) | exit 0 |

## 28. Files Changed

Schema/migration: `prisma/schema.prisma`, `prisma/migrations/20260928090000_f3_leave_availability/`. New: `src/lib/leave/{leaveRules,approverCore,leaveService,availability,visibility,leaveQueries,public,resourceOverlay}.ts`, `src/app/leave/{page,actions,LeaveBits}.tsx`, `src/app/leave/approvals/page.tsx`, `src/app/leave/team/page.tsx`, `src/app/admin/leave-types/{page,actions}.tsx`, tests `leave/leaveRules.test.ts`, `f3LeaveBehavior.test.ts`, `f3ResourceComposition.test.ts`, `f3Leave.db.test.ts`, `scripts/f3-seed-browser.ts`. Modified: `capabilities.ts`, `notificationEvents.ts`, `adminNav.ts`, `components/Nav.tsx`, `admin/audit-log/page.tsx`, `resourceCandidateScoring.ts`, `resourceBoard.ts`, `app/resources/page.tsx`, `admin/resource-management/page.tsx`, `resourceForecastServer.ts`, `admin/resource-forecast/page.tsx`, `insights/teamLead360.ts`, `team/360/page.tsx`, `insights/attentionCentre.ts`, `ai/toolRegistry.ts`, `admin/projects/[projectId]/{actions,page}.tsx`, `dbTestSetup.ts` (guard), `ai/__tests__/setup.ts` (mock), and two tool-count assertions plus one navigation test mock.

Disposable databases left locally: `xone_f3_verify`, `xone_f3_dbtest`, `xone_f3_browser` (plus earlier F1/F2 ones). Temporary shadow/clone DBs were dropped.

## 29. Remaining Conditions

1. **Approver deactivated after submission**: the request stays PENDING with an inactive approver; the requester can cancel and resubmit (which re-resolves). There is no reassign mechanism (deliberately out of scope).
2. **Race losers**: the loser of a concurrent decision gets a "refresh and try again" message; there is no automatic retry.
3. **Leave type visibility**: type names such as "Sick" are visible in the authorized team/org list and to approvers. If the organization considers that sensitive, rename or restrict it; the reason and Resource/AI surfaces are already protected.
4. **Local-time "today"**: availability uses the server's local calendar day; a deployment in a different timezone than its staff needs an explicit timezone setting (not part of F3).
5. **Public holidays / weekends / balances / accrual** are not modeled (out of scope); a request counts calendar days.
6. **Production is not migrated.** The migration is additive and verified, but must be applied deliberately, with consent, before F3 code runs there.
7. Candidate leave-conflict badge and live Attention items were verified by tests, not in the browser; AI tools were verified through the executor, not against a live model.

## 30. F4 Readiness

The availability contract (`resolveUserAvailability(ies)`, `listApprovedLeave`) and the authorized public contract (`leave/public.ts`) are stable extension points; the overlay is read-only and independent of assignments, so later features (capacity planning with leave, delegation) can consume them without changing F1/F2 semantics. F4 was not started.

## 31. Final Recommendation

F3 meets its scope, is additive, and is verified by unit, real-MySQL, mutation, migration-clone, and browser evidence. The remaining conditions are documented, small, and non-blocking for V1 consolidation. Production rollout still needs the user's explicit consent.

XONE V1 F3 VERIFIED — READY FOR V1 CONSOLIDATION
