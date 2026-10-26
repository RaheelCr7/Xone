# XOne V1 F4 — Consolidation & Operational Readiness

Date: 2026-09-26. Scope: F4 only (no new domain module, nothing post-V1). **Production was not touched**: no deploy, no production migration, no production data access.

## Overall Result

F1, F2 and F3 remain intact and the V1 experience is now coherent and operable: project leadership readiness is visible and remediable, the main allocation import path was rehearsed end to end on a disposable database, navigation and Home/role views are consolidated, Attention is actionable and was browser-tested, the AI tool layer and its failure behavior were exercised over real HTTP against the real route and database, the eight personas were validated in a real browser, and all quality gates pass. Three things could **not** be validated with real external resources (live AI provider, live SMTP mailbox, production data-load procedure) and are listed as conditions, so the release candidate is **not tagged**.

## Baseline

| Item | Value |
|---|---|
| Unit tests before F4 | 547 |
| Real-MySQL tests before F4 | 29 |
| F1 reconciliation before | 52/52 |
| Baseline gates | run at the end of F3 on the identical tree (TypeScript, Test TypeScript, Prisma, ESLint, Turbopack, Webpack all green); F4 started from that tree |

## F1/F2/F3 Status

All F1, F2 and F3 tests still pass unchanged in the totals below (87 F1 unit tests, 53 F2 unit tests, F2 10 + F3 19 real-DB scenarios). Deliberate behavior changes made in F4, each covered by tests: Resource visibility for Team Leads and Development Managers now follows F1 ownership (see Team Lead Experience); an ownership error message and two leadership messages were reworded; resource notification links moved from `/resources` to `/resources/my-projects`. None changes ownership, scoring, availability or leave semantics.

## Main Allocation Data Readiness

Rehearsed on disposable `xone_f4_verify` (clone of the local demo database, project tables cleared):

| Step | Result |
|---|---|
| Dry run | 9 projects, 74 ASSIGN, 12 no-assignment, 2 manual splits, 11 unresolved names reported and **not created**; zero writes |
| Write import (validated Resource command) | 74 assignments created; `User`, `Role`, `Department` checksums identical before/after |
| Ownership after import | all 74 assignments have **no responsible Team Lead** — the blocker F4 exists to resolve |

The import script's write guard was extended to also allow disposable `xone_f4_*` databases (explicit flag still required, local host only, backup manifest verified); no existing guard was weakened. The script still refuses non-local targets by design (see Remaining Conditions).

## Project Leadership Readiness

`/admin/project-readiness` (Admin → Project readiness; also linked from Attention). Per project: Development Manager, Team Leads, status, READY/BLOCKED, and the exact blockers: missing Development Manager, no Team Lead, more than five Team Leads, assignments missing a responsible Team Lead, assignments whose Team Lead is inactive or no longer leads the project. Current and future assignments only. Computed through the F1 effective-context batch contract, so it agrees with what F2 will do. Visible to Admin and Management; read-only without `canEditAssignment` (verified: Management sees zero checkboxes and no apply button). Browsing is never blocked; workflows needing ownership fail with clear messages.

## Assignment Team Lead Backfill

Explicit, per-assignment choice from that project's own Team Leads (never first, never DM/manager/HOD). Filter by project, select, apply. Rules: same-project Team Lead only; only assignments with **no** owner (existing owners go through Change Team Lead, which keeps history); ended assignments refused; one Serializable transaction per assignment with before/after audit (`RESOURCE_TEAM_LEAD_BACKFILLED`); partial failures reported per assignment; no new assignment rows; failing audit rolls the change back. Choosing no Team Lead for a selected assignment is refused ("none is chosen automatically"; verified in the browser). Mutation checks: skipping the same-project validation (2 tests fail), allowing overwrite (1), readiness ignoring a missing owner (1+2), all caught.

## Migration Runbook

`.xone/XONE_V1_DATA_MIGRATION_RUNBOOK.md`: rules, preconditions, backup + checksums + counts, schema migration, master data, the easy-to-miss V1 prerequisites (one Head of Delivery, KPI templates, a current review period, scoring capability for owners), import (dry-run/write, policy table), leadership setup, backfill, verification, rollback, and the rehearsal evidence. Existing guards untouched.

## Navigation

Grouped into Home / My Work / Team / Resources / Performance / Insights / Organization / Administration. Fixes: the two different "Requests" (score concerns vs resource requests) are now "Score requests" and "Resource requests"; "My assignments" is "My allocation"; Resource planning tabs sit under Resources; Resource Overview is shown only with `canViewAllResources` or `canViewForecast` (it is organization-wide); the Upcoming Releases badge counts only the viewer's own scope. Automated: every link for seven personas resolves to a real page, no duplicate links or labels, employee has no admin routes, team lead has no organization-wide admin, management has no edit tabs, resource manager gets readiness.

## Employee Experience

New **Home** (`/home`, root and login now land here): project(s), responsible Team Lead, Development Manager, Single/Shared/Bench state, upcoming assignments, availability and next approved leave, current review period + my review status + latest approved score, top Attention items. Composed from public contracts only; each block reports its own unavailability. Browser: Emma (Artea 100%, Team Lead and DM shown, "Partially available"), Ben (Bench + On leave), Mia (upcoming move shown). Admin, Resource, Management and audit URLs refuse or redirect an Employee; another employee's data does not appear.

## Team Lead Experience

Home shows Reviews to score; Attention shows "N reviews waiting for your scoring"; Team Lead 360 gained Reviews-to-score and the leave column. **Defect found and fixed in browser validation:** a Team Lead saw the organization-wide Resource Overview and the Allocation Board scoped by reporting hierarchy rather than F1 ownership. Now `getResourceScope` adds F1-owned resources (assignment snapshot / active project team / Development Manager projects) and the Overview needs an organization capability. Verified: TL sees Emma/Sara/Omar/Mia (owned), not the unrelated person. Scoring in the browser: 3 due → scored Emma → 2 due, Attention updated.

## Development Manager Experience

Home shows managed projects with READY/BLOCKED and blockers; project view page shows "Ownership ready/incomplete", the team, Shared markers and a leave column; no assignment edit controls (`/admin/projects/<id>` has no assign form for a DM without `canAssignResources`). Also approves the Team Lead's reviews (chain verified).

## Resource Manager Experience

Attention: CRITICAL "N assignments cannot be scored", new resource request waiting. Readiness page with backfill; Overview, Board, Forecast with leave overlay; assignment with approved-leave overlap succeeds and shows the notice. Browser remediation: MMG backfilled through the UI.

## Performance Manager Experience

Reviews & approvals, All scores, Calibration, Staff Roles & KPIs; **Management override in the browser**: Sara's 50% → 100% with a mandatory reason, revision 2, original scorer/owner/ownership snapshot preserved, audit row.

## Management Experience

Management 360 gained an operations snapshot (Shared, On leave today/half day/starting soon, Projects blocked, Assignments without a Team Lead), each tile "Unavailable" when its source fails (never a healthy zero). Org-wide leave list without reasons; audit log with backfill and override entries; readiness read-only.

## Super Admin Experience

Attention shows the leadership-incomplete group and missing-Team-Lead group; Admin → Projects set a Development Manager (CAB) and added a Team Lead (DIB) → 9 of 9 READY; Project readiness backfill; audit; AI.

## Attention Centre

Owner-specific, deduplicated items: scoring due (scorer), performance approval (approver), leave approval (approver; urgent ones individually, others grouped), new resource requests and proposed candidates (Resource Manager), project leadership incomplete (grouped, only for people who can fix it), assignments missing a Team Lead (grouped, only `canEditAssignment`). Release-approaching bench risk was already present. **Browser lifecycle**: right persona sees it (Manager: leave; TL: scoring; RM: 4 unscoreable; Super Admin: leadership), wrong persona does not (Employee, DM without those capabilities), click goes to the right page, and the item changes after the action (leave approved → gone; scored → 3→2; backfill → 4→2).

## AI Live Validation

**Not validated against a live model.** No provider credentials exist in the environment. Instead the real `/api/ai/chat` route was driven over real HTTP against a deterministic OpenAI-compatible stand-in (`scripts/f4-ai-stub.cjs`: maps a question to tool calls and answers only from the tool results), with the real tools, authorization and database. Recorded: provider `openai`-compatible, model `stub-model`, endpoint type chat-completions, timeout 4000 ms; no key logged (server logs searched).

The nine required questions were run as Employee, Team Lead, Development Manager, Resource Manager, Management and Super Admin. Answers were compared with the database: Sara is the only Shared resource; leave today = Ben (full), Emma (half), Sara; Team Lead's waiting reviews = Mia, Omar (Emma already scored); Employee score 100% = the approved review; readiness `[]` after remediation; "Who is assigned to Artea?" returns the authorized team. Employee correctly receives denials for bench, shared-organization, readiness and scoring tools and sees only their own leave. **Fixed while testing:** `getProjectDetails` returned no assignments; added `getSharedResources`, `getMyPerformance`, `getMyAttention`, `getProjectLeadershipReadiness`, `getMyScoringWork`; tool errors no longer leak internal text; the route now returns `partial: true` when a tool fails or refuses and its ungrounded-answer guard covers leave/availability/attention/review words. AI never writes.

## Notifications / SMTP

**Live SMTP not validated:** the configured mailbox credentials are rejected by the provider (authentication failure), so no real mailbox was used and nothing was sent externally. The real nodemailer transport was exercised against a local SMTP sink (`scripts/f4-smtp-sink.cjs`) with four representative events triggered from the browser: leave submitted (→ approver), leave decided (→ employee), score submitted (→ approver), resource assigned (→ resource). Each produced the correct recipient, HTML body and a link that resolves to the right page; no leave reason, password or token appeared; in-app rows written. **Defect fixed:** six resource notifications sent employees to `/resources` (the Allocation Board, which they cannot open); now `/resources/my-projects`. A static matrix test scans every `notify` call: links exist, no employee-facing link to a forbidden page, no secret/reason in bodies, retryable events carry idempotency keys (mutation-verified). Reminder: `APP_URL` defaults to the historical host when unset (reconcile warns).

## Cross-Module Journeys

Real-DB (`f4Journeys.db.test.ts`, 13 tests) and browser:

| Journey | Result |
|---|---|
| 1 Normal employee | TL sees and scores; Attention clears; Management sees the approved score; AI availability/bench answers agree. Browser: full chain TL → DM → Head of Delivery approval |
| 2 Transfer | old period stays with TL-A, next resolves TL-B, Resource context flips on the date, future owner visible (DB); browser shows the upcoming move. The effective-date flip itself is verified in DB only |
| 3 Shared | Shared, HOD owns scoring, project TLs refused, leave overlay without changing Shared; browser: Head of Delivery scored Sara, snapshot HOD/SHARED/2 |
| 4 Bench | derived Bench, manager fallback, leave coexists, AI lists them |
| 5 Leave | assignment rows byte-identical, availability follows approval, TL/DM see it, outsider refused, no reason/type in AI, cancel restores |
| 6 Override | see Performance Manager Experience |
| 7 Leadership blocked | BLOCKED with exact blockers, assignment and scoring fail safely with no substitute owner, remediation by explicit choice makes scoring work and turns READY; reconciliation loses the blocker |

## Privacy Matrix

Target: a Developer on Artea with approved leave. Generated by `f4PrivacyMatrix.db.test.ts` (real DB, real scoping functions and AI tool).

| Persona | Performance score | Performance detail | Allocation | Leave dates | Leave type | Leave reason | Audit details | AI availability |
|---|---|---|---|---|---|---|---|---|
| Employee (self) | yes | no | yes | yes | yes | **yes** | no | yes |
| Peer employee | no | no | no | no | no | no | no | no |
| Team Lead (owner) | no | no | yes | yes | yes | no | no | yes |
| Team Lead (other team) | no | no | no | no | no | no | no | no |
| Development Manager | no | no | yes | yes | yes | no | no | yes |
| Direct manager / approver | no | yes | no* | yes | yes | **yes** | no | no* |
| Resource Manager | no | no | yes | yes | yes | no | no | yes |
| Performance Manager | yes | yes | no | no | no | no | no | no |
| Management | yes | yes | yes | yes | yes | no | yes | yes |
| Super Admin | yes | yes | yes | yes | yes | no | yes | yes |

\* the approver persona here holds only `canViewPerformanceDetail`; leave visibility for the approver comes from the request itself (dates, type, reason), Resource allocation needs `canViewResources`. The leave reason is visible only to the requester and the approver; leave type appears only in the authorized list and to the approver, and never on Resource surfaces or in AI. Root/admin regression (`f4AdminRegression.db.test.ts`, 6 tests, mutation-verified): delegated admins cannot reset/suspend/remove Super Admins or reset other administrators, password reset invalidates sessions and audits atomically without the password, only a Super Admin grants or revokes root and never their own last access, no capability → no database change, Admin Roles never apply to root.

## Timezone / Date Semantics

`APP_TIMEZONE` (organization timezone, IANA). Applied at server start through `src/instrumentation.ts` by pinning the process timezone, so every local-date computation agrees; invalid value is logged and ignored. Not per-user. Unit-tested: "today" flips correctly across timezones for leave, forecast horizons and the review-period ownership instant (which is a timezone-independent instant). Reconcile flags a missing or invalid value. Not exercised end-to-end in a different timezone in the browser.

## Reconciliation

`scripts/v1-reconcile.ts` (read-only; safe on production; prints database name; exit 1 on BLOCKER): configuration (timezone, `APP_URL`, secrets, SMTP, AI), users, capabilities, exactly one Head of Delivery, projects/leadership/ownership, derived Bench/Shared, review-period scoring ownership, KPI template coverage, Head of Delivery and Team Leads can open scoring work, leave integrity, and the main-allocation cross-check (Exit Path still active, unresolved names). On `xone_f4_verify`: **5 BLOCKERs before browser remediation, 0 after**; WARNINGs remaining are real-data items (no APP_TIMEZONE in that environment, 88 staff without a manager, 2 READY-but-PLANNED projects, 6 Exit Path accounts active, 12 unresolved names).

## Disposable DB Validation

`xone_f4_verify` (clone of the local demo, then import → leadership → backfill → persona fixture → browser remediation) and `xone_f4_dbtest` (fresh full migration chain) with `xone_f1_f4check` (F1 fixture migrated through the full chain). F1 reconciliation **52/52**; F2 scenarios (10) and F3 scenarios (19) pass in the 49; F4 scenarios 20; F4 reconciliation BLOCKER 0. Counts and historical rows intact (F3 migration clone checksum evidence in the F3 report; F4 adds no schema change).

## Browser Validation

Personas exercised in a real browser against `xone_f4_verify` (clone of the repo on its own port, SMTP and AI pointed at local stand-ins): Employee, Manager, Team Lead, Development Manager, Resource Manager, Performance Manager, Management, Super Admin (plus Head of Delivery, Bench and Mover employees). Areas: login/logout, Home, My Projects, Performance (scoring, approval, override), Leave (F3 flows re-run), Attention (lifecycle), Resource Overview/Board/Forecast, Team Lead 360, Management 360, Admin Projects, project leadership, assignment Team Lead ownership (bulk backfill), AI (widget and API), audit log. The Employee's navigation links were swept with real requests (all 200, no errors) and the key pages of every other persona were driven and read; browser console output was not separately audited in F4. No reason text appeared on any page shown to a non-requester/approver.

## Performance / Query Review

New pages use existing batch contracts (`resolveEffectiveResourceContexts`, `resolveUserAvailabilities`, one readiness read of ~4 queries) — no per-row queries. Representative scale in the browser database: 145 users, 9 projects, 80+ assignments, leave, request, reviews. Dev-mode server timings after warm-up: Home ~115 ms, Attention ~90, Management 360 ~80, Readiness ~65, Allocation Board ~400 (slowest), Overview ~58, Forecast ~140, Team Lead 360 ~65, Team leave ~45, Project view ~110. No benchmark beyond that was attempted.

## Security / Secrets Review

Hard-coded fixture passwords removed from all four seed scripts (they now require `XONE_FIXTURE_PASSWORD`) and from the F3 report; real employee source data (`scripts/data/`), allocation import result JSONs, the backup manifest and one browser-probe capture are git-ignored (kept on disk, not committed); `.env.example` gained the new keys, blank. Staged content scanned for passwords, keys, tokens, DB credentials, fixture passwords and SMTP text: none. `.env` and `.xone/backups/` remain ignored. AI tool errors are sanitized; AI keys are never logged.

## F1 Regression

52/52 reconciliation; 87 F1 unit tests; F1 rules (Development Manager, 1–5 Team Leads, assignment ownership, future moves, Team Lead changes, Shared, Bench, effective context) verified in DB journeys and browser.

## F2 Regression

53 F2 unit tests + 10 real-DB scenarios: single → Team Lead, Shared → Head of Delivery, Bench fallback, historical snapshots, override, resubmission; plus F4 browser evidence of Team Lead and HOD snapshots and override.

## F3 Regression

Leave approval, availability, overlap/half-day, privacy, Resource overlay, AI leave tools: 19 real-DB scenarios + unit tests + browser re-runs (submit, approve/reject, cancel, overlay, upcoming leave).

## Quality Gates

| Gate | Result |
|---|---|
| TypeScript (`npx tsc --noEmit --incremental false`) | PASS |
| Test TypeScript (`npx tsc -p tsconfig.test.json --noEmit`) | PASS |
| Prisma (`npx prisma validate`) | PASS |
| ESLint (`npm run lint`) | PASS |
| Unit tests (`npm test`) | 584 passed (63 files) |
| Real-MySQL (`npm run test:db`) | 49 passed (5 files) |
| Turbopack (`npm run build`) | PASS |
| Webpack (`npm run build -- --webpack`) | PASS |

**Tests before F4: 547. Tests added: 37 (timezone 4, readiness 6, navigation 13, AI 9, notification matrix 5). Tests after F4: 584.**
**Real DB tests before: 29. Added: 20 (journeys/backfill/scope 13, admin regression 6, privacy matrix 1). After: 49.**
F1 reconciliation 52/52. F2 scenarios 10/10. F3 scenarios 19/19. F4 reconciliation BLOCKER 0 (after remediation on the disposable database).
Mutation checks in F4 (all caught): backfill same-project validation, backfill overwrite, readiness missing-owner, session invalidation, root guard, notification links.

## Candidate Commit

`022ea45d28684fd11f89d9b95fe1b352d6464eaa` ("XOne V1 release candidate: F1-F4 …"), created on `main` after all gates passed, not pushed. It is the first commit since August (the repository had ~400 uncommitted files), so it is large. `git status` after the commit: working tree clean. A second small commit records this report.

## RC Tag

**Not created** (`xone-v1-rc1` withheld) because release blockers remain (below).

## Release Runbook

`.xone/XONE_V1_RELEASE_RUNBOOK.md`: go/no-go, environment variables (incl. `APP_URL`, `APP_TIMEZONE`), timezone, backup, migration, root attestation, leadership/import/backfill, verification, build, ordered smoke tests, rollback, post-deploy reconciliation. Production execution not performed.

## Remaining Conditions

Release blockers:

1. **Live AI provider not validated.** Needs real credentials; validate with the nine questions and the six personas, and confirm model wording never speculates about reasons for leave (the tool layer already withholds reasons and types).
2. **Live SMTP not validated.** The configured mailbox credentials are rejected; a working test mailbox is required to close it (transport, HTML, links and privacy are already verified against a local sink).
3. **No production data-load procedure.** The allocation import refuses non-local targets by design and the source identity map covers demo accounts; loading real people needs a separately approved, supervised procedure (verified real identity mapping, production-specific guard, backup attestation). No guard was relaxed in F4.

Non-blocking, to accept or schedule:

4. Production environment needs `APP_URL` and `APP_TIMEZONE`; without them emails link to the built-in default host and "today" follows the server.
5. Scoring owners (Head of Delivery, Team Leads) need `canViewPerformanceDetail`; reconcile blocks on it, the data load must grant it.
6. Real data still to decide: 6 Exit Path accounts active, 12 unresolved names not onboarded, 88 demo staff without a manager (their leave falls back to the Head of Delivery), KPI templates and review periods must exist.
7. AI cannot answer "which reviews across the organization are waiting for scoring" (it lists the user's own); management-level org-wide unscored view exists in Management pages only.
8. The Journey 2 effective-date flip and non-server-timezone behavior are verified by tests, not by waiting for the date / changing the browser machine's timezone.
9. `/performance/360/<other person>` shows a bare "Unknown" page for an unauthorized viewer (safe, unfriendly).
10. The approver deactivated after submission (F3) still needs cancel-and-resubmit.

## Production Readiness

Not ready to release until conditions 1–3 are closed. The software itself is in release-candidate state: every gate is green, the data and leadership path is rehearsed and repeatable, and the read-only reconciliation gives an objective go/no-go on the real database.

## Final Recommendation

Close the three blockers with real resources (AI key, working test mailbox, an approved production load procedure), run `scripts/v1-reconcile.ts` against the target database, then tag `xone-v1-rc1` from commit `022ea45`. Do not deploy or migrate production without explicit authorization.

XONE V1 VERIFIED WITH CONDITIONS — RELEASE BLOCKED
