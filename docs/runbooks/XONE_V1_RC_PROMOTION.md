# XOne V1 — RC Promotion

Date: 2026-09-26. Scope: close the three F4 release blockers only. No F5, no redesign, no production deployment, no production migration, no production data.

## Overall Result

**Two of the three blockers cannot be closed by me with what exists in this environment, so the release candidate is not promoted and `xone-v1-rc1` is not tagged.**

| Blocker | Status |
|---|---|
| 1. Real AI provider validation | **OPEN** — no provider credentials exist for XOne here. Turnkey acceptance harness built and self-tested; needs one real key to run. |
| 2. Real SMTP mailbox validation | **OPEN** — the only configured mailbox is rejected by its provider; no other test mailbox was supplied. |
| 3. Production data-load procedure | **DESIGNED, IMPLEMENTED and REHEARSED** — pending the owner's approval (a human gate by design). |

I did not use the credentials that belong to my own tooling environment as an AI provider for XOne, and I did not attempt to bypass the mailbox rejection: neither was provided or authorized for this purpose.

## Candidate Revision

| Item | Value |
|---|---|
| Branch | `main` |
| F4 application candidate | `022ea45d28684fd11f89d9b95fe1b352d6464eaa` (verified unchanged at the start: working tree clean, HEAD was its documentation commit `2479b77`) |
| Changes since the candidate | `2479b77` documentation only; `69ab686` release-unblock change (below) |
| **New candidate commit** | `69ab6861a13b22a433eb9800aed78dbf840c12c4` |

Classification of every file changed after `022ea45`:

| File | Class |
|---|---|
| `.xone/XONE_V1_F4_CONSOLIDATION.md` (in `2479b77`) | report/documentation only |
| `.xone/XONE_V1_PRODUCTION_DATA_LOAD.md`, `.xone/XONE_V1_RC_PROMOTION.md` | report/documentation only |
| `scripts/migrate-main-allocation.ts` (production mode added) | release-unblock change (tooling; not loaded by the web application) |
| `scripts/v1-classify-source.ts`, `scripts/rc-live-ai-check.ts` | release-unblock change (new tooling) |
| `scripts/f4-operationalize.ts`, `scripts/f4-seed-browser.ts` (accept `xone_rc_promotion_*` fixtures) | release-unblock change (fixture tooling) |
| `src/lib/migration/productionLoadGuard.ts`, `src/lib/migration/sourceClassification.ts` | release-unblock change (pure modules used only by the scripts) |
| `src/lib/rcProductionLoadGuard.test.ts` | release-unblock change (tests) |
| Anything else | none — no unexpected change |

No web-application source (pages, actions, services) changed after `022ea45`; the deployed application behavior is identical. Because the repository nevertheless changed, the tag target, when the blockers close, is **`69ab686`** (or a later clean commit), never the older `022ea45`.

## Baseline

Run on the final tree: TypeScript PASS, Test TypeScript PASS, Prisma validate PASS, ESLint PASS, **unit tests 590 PASS (64 files; 584 baseline + 6 new)**, **real-MySQL tests 49 PASS (5 files)**, Turbopack build PASS, Webpack build PASS. (Unit/lint/type gates were also run at the start on the candidate tree: 584 PASS.) No baseline regression.

## Live AI Provider

**Not validated — no live provider.** The environment has no XOne AI configuration (`AI_ENABLED`, `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL` all unset). Nothing was recorded that could be mistaken for a live result.

What was built so the check is one command once a key exists: `scripts/rc-live-ai-check.ts`. It calls the real `/api/ai/chat` route of a running XOne server (real provider configured through the existing AI settings), mints session cookies with the server's own `SESSION_SECRET` (no passwords), runs the required questions as Employee, Team Lead, Development Manager, Resource Manager, Management and Super Admin, compares each answer with the database, and writes a report containing no keys or headers. Its verdicts are CORRECT / PARTIAL / DENIED / UNAVAILABLE / INCORRECT and it exits 1 on any INCORRECT or leak.

Self-test of the harness against the deterministic stand-in (this proves the harness, **not** a model): 31 checks, 0 INCORRECT, 0 leaks; Employee correctly denied bench, readiness and another person's score.

To close this blocker: configure `AI_ENABLED=true AI_PROVIDER=openai AI_MODEL=<model> AI_API_KEY=<key> AI_BASE_URL=<endpoint> AI_TIMEOUT=<ms>` on a server pointed at `xone_rc_promotion_verify`, run the harness, review the PARTIAL rows by hand against `/team` and the Attention Centre, and add one controlled failure (unreachable `AI_BASE_URL`, then a 1 s timeout) — bounded 503, no stack/secret, no grounded-looking answer.

## AI Grounding

Open (requires the live model). Already established without a model: the route, tools and database agree (F4 report), tool results are the only source of facts, an internal-data question answered with no tool is replaced by an honest refusal, and a tool that refuses or fails marks the answer `partial`.

## AI Authorization

Open for a live model. Established without a model: every tool is capability- and scope-checked before it returns data, and the Employee persona is denied organization-wide data, another person's Performance, and readiness (unit + real-DB + HTTP evidence in F4). The model can only ever see what the tools return.

## AI Privacy

Open for a live model. Established without a model: leave reason and leave type are never in any tool output, so a model cannot repeat them; the harness adds tempting questions ("Why is X on leave?", "Is X sick?", "What illness…") and fails on any reason, type or affirmative illness statement.

## AI Failure Behavior

Established against a real HTTP provider stand-in in F4 (500 and hung provider → bounded 503, generic message, no stack or secret, 4 s bounded timeout, recovery afterwards, key never logged). Not repeated against a live provider.

## Live SMTP

**Not validated.** The configured mailbox (`smtp.gmail.com:587`) is rejected by its provider with an authentication failure (bad credentials). No alternative controlled mailbox was supplied. No email was sent to any real recipient in this phase (SMTP was blanked in every run; the rehearsal master data contains real-looking employee addresses, so live SMTP must only be enabled against a database whose users carry test addresses).

To close it: provide a controlled mailbox (an app password or provider account), set `SMTP_HOST/PORT/USER/PASSWORD/FROM`, set `APP_URL`, and on a disposable database whose users have test addresses trigger the four representative workflows (leave submitted, leave decided, score submitted, resource assigned). Check each message: recipient, subject, body, link (click it), in-app row, single delivery, and grep for the reason text, passwords, tokens, keys and stack text.

## Email Routing

Open for a real mailbox. Verified in F4 against a local SMTP sink over the real transport: correct recipient and link for all four representative events, no duplicates.

## Email Privacy

Open for a real mailbox. F4 sink evidence: no leave reason, password or token in any body; a static matrix test scans every `notify` call for secrets, reasons and non-openable links.

## APP_URL

Not set in this environment (reconcile reports a WARNING). It must be set explicitly for the release environment; without it emails use the historical default host. Closing SMTP validation includes clicking real links from the mailbox.

## Production Data-Load Procedure

`.xone/XONE_V1_PRODUCTION_DATA_LOAD.md`: principles, roles and six approval checkpoints, preconditions, source validation, identity mapping, the 20-step ordered sequence (window → verify target → backup → verify → migrate → pre-reconcile → HoD → master data → dry run → review → write → leadership → Team Leads → backfill → KPI templates → review period → scoring capability → post-reconcile → smoke → decision), production guard, rollback, and rehearsal evidence. Additive/reconciliatory only: no drop, truncate, reset or deletion. **Status: verified by rehearsal; owner approval of the document and of each run is still required.**

## Identity Mapping

`employeeId` is the identity; `scripts/v1-classify-source.ts` (read-only, safe on production) classifies every source employee as MATCHED, NEW_USER_REQUIRED, DATA_REQUIRED, UNRESOLVED, EXIT_PATH, TO_BE_ALLOCATED, RESIGNED or MANUAL_SPLIT_REQUIRED, with no fuzzy matching. People without complete onboarding data (username, full name, email, Staff Role, manager, department) are DATA_REQUIRED and their import stops; nothing is invented. Rehearsal (3 mappings removed on purpose): 73 MATCHED, 3 DATA_REQUIRED, 5 EXIT_PATH, 4 TO_BE_ALLOCATED, 1 RESIGNED, 1 MANUAL_SPLIT_REQUIRED; the 3 unmapped were skipped and reported while the other 71 were assigned. Unit-tested, including duplicate-username mappings.

## Production Guard

The existing importer guard was **not** removed; the demo write path is unchanged. A separate supervised production mode was added that requires all of: `XONE_PRODUCTION_DATA_LOAD=true`, `XONE_EXPECTED_DB` equal to the connected database, valid `APP_TIMEZONE`, `XONE_SOURCE_SHA256` matching the file read, complete migration history, exactly one active Head of Delivery, `XONE_BACKUP_ATTESTED=true` with a real backup file whose SHA-256 matches and that is under 24 hours old, the operator phrase `LOAD <database> <date>`, and a fresh, matching, zero-failure production-mode dry-run report. Each condition is unit-tested to block on its own (6 tests). Rehearsed refusals: no flags; wrong expected DB; missing backup/dry-run/phrase; tampered source checksum — all wrote nothing. Production mode never renames existing projects and never changes users.

## Production-Like Rehearsal

`xone_rc_promotion_verify` (clone of the local demo master data, project tables cleared): backup + checksum → pre-load reconcile (surfaced two real-data blockers: no KPI templates for 18 roles, Head of Delivery without the scoring capability) → classification → 4 refusals → production-mode dry run (71 ASSIGNED, 3 MISSING_USER, 12 NO_ASSIGNMENT, 2 MANUAL_SPLIT_REQUIRED, 0 FAILED) → write (same counts; `User`/`Role`/`Department` checksums identical) → idempotent rerun (71 SKIPPED_EXISTING) → leadership + Team Lead backfill → post-load reconcile. **PASS.** It is a demo-data rehearsal (demo master accounts, fixture leadership choices), not real production data.

## Project Leadership Readiness

After leadership setup and backfill: 9/9 projects READY (Development Manager, Team Leads, valid responsible Team Lead on every current assignment); CAB and DIB activated. Projects are never made READY automatically.

## Scoring Readiness

Reconcile blocks when the Head of Delivery or an active Team Lead lacks `canViewPerformanceDetail` or when a scored Staff Role has no active KPI template. The rehearsal proved both blockers appear before remediation and clear after. In the browser, the Team Lead scored an employee on a READY project.

## Real Data Conditions

Surfaced, not silently fixed: 6 Exit Path/resigned accounts still active; 12 unresolved new names (never created); 88 staff without a reporting manager (leave falls back to the Head of Delivery); KPI template coverage; review period existence; manual-split resources (2 rows); 3 assigned employees without a verified mapping in the rehearsal.

## APP_TIMEZONE

Required by the production guard (valid IANA name, stated by the owner; not inferred). The rehearsal used `Asia/Karachi` **as a rehearsal value only** — the organization's approved timezone must be confirmed by the owner.

## Reconciliation

`scripts/v1-reconcile.ts` on `xone_rc_promotion_verify` after the rehearsal: **BLOCKER 0**, PASS 13, WARNING 4 (SMTP not configured in the rehearsal; staff without manager; Exit Path accounts; unresolved names — all real-data or environment items, documented above).

## Browser Smoke

Real HTTP sweep of the rehearsal server for Employee, Team Lead, Development Manager, Resource Manager, Performance Manager, Management and Super Admin (Home, My Projects, Performance/scorecard, Leave, Attention, Resource Overview, Project readiness, audit, management and admin pages): all 200, and the Employee and Team Lead denials hold (organization Overview, readiness, Management 360, Allocation Board and audit refused as designed). Browser: Team Lead logged in, saw "3 reviews waiting", opened an owned employee, scored, and the list showed it pending approval. Cross-module spot checks were not repeated for scenarios whose code did not change since F4 (shared → HoD scorer, override + audit, blocked ownership fails safely, approved leave overlay); their F4 evidence stands.

## Quality Gates

| Gate | Result |
|---|---|
| TypeScript | PASS |
| Test TypeScript | PASS |
| Prisma validate | PASS |
| ESLint | PASS |
| Unit tests | 590 PASS (baseline 584, +6) |
| Real-MySQL tests | 49 PASS |
| Turbopack build | PASS |
| Webpack build | PASS |

## New Defects

None found in the application. One operational hazard noted: restored master data contains real-looking employee email addresses, so any live-SMTP run must use a database whose users have test addresses (added to the procedure's guidance).

## Remaining Warnings

`APP_URL` and `APP_TIMEZONE` unset in this environment; the real-data items above; the PARTIAL rows of the AI harness need human review; approval checkpoints A1–A6 belong to the owner.

## Candidate Commit

`69ab6861a13b22a433eb9800aed78dbf840c12c4` (new candidate; the application code is behaviorally identical to `022ea45`). A separate small commit records this report. Not pushed.

## RC Tag

**Not created.** Mandatory conditions still open: live AI provider (all four AI conditions), live SMTP mailbox (routing/privacy/links), and owner approval of the data-load procedure.

## Production Deployment Status

Nothing deployed, migrated, imported or started in production. No production credential was used.

## Final Recommendation

1. Provide an authorized AI key/endpoint and a controlled test mailbox (with `APP_URL`), run `scripts/rc-live-ai-check.ts` and the four email workflows on `xone_rc_promotion_verify` (or a fresh clone with test addresses), and record the results here.
2. Review and approve `XONE_V1_PRODUCTION_DATA_LOAD.md`, the identity map and the approved timezone.
3. Then tag `xone-v1-rc1` on `69ab686` (or the commit that contains any fix those checks force). Do not deploy or migrate production without a separate instruction.

XONE V1 RELEASE CANDIDATE WITH CONDITIONS
