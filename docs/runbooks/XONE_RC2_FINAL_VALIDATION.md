# XOne V1 RC2 Final Validation

## Overall Result

**NOT READY.** Five of six persona workflows passed, the updated candidate passed local regression and the intended Vercel install/build, and optional-resource failure displayed unavailable values. The Team Lead candidate-proposal workflow is unavailable under the tested Team Lead role. Live SMTP and real AI remain externally blocked. The Vercel deployment does not guarantee the accepted one-application-instance topology. The staged build was **not promoted**.

## Candidate Revision

- Branch: `main`; HEAD: `dc2a7080c091d6972ef35abf9329afa54e526e0a`.
- The working tree is intentionally dirty (307 porcelain entries including this report). It is not an immutable release candidate. The local browser app used a disposable MySQL database, `xone_verify_main_allocation_preflight`; Production database access was read-only for the staged `/login` smoke.
- Updated staged Production-target deployment: [dpl_2ECGCros6YSkCepPB9XRLqK5WDvq](https://vercel.com/team-x-28eb/kpi-scorecard/2ECGCros6YSkCepPB9XRLqK5WDvq), unique URL `https://kpi-scorecard-8ibm5ytwa-team-x-28eb.vercel.app`. Its production aliases were not promoted; `vercel alias ls` confirmed all three XOne live aliases still target `kpi-scorecard-4nxewruvd-team-x-28eb.vercel.app`.

## Candidate Drift

Compared every one of the 291 entries in `RC1_COMPLETION_CANDIDATE_SHA256.txt`; no entry was missing. The four changed manifest paths are:

| Path | Classification | Reason |
| --- | --- | --- |
| `.vercelignore` | EXPECTED | Pre-existing RC1-to-RC2 Vercel packaging change. |
| `package.json` | EXPECTED | Pre-existing Prisma `postinstall` for Vercel. |
| `src/app/admin/projects/[projectId]/page.tsx` | EXPECTED | RC2 correction: add future assignment start date and scheduled-release date-change controls. |
| `vercel.json` | EXPECTED | Set exact `npm ci` install command for the intended Vercel build. |

New `.xone/rc2-*.json` files and this report are TEST/VALIDATION ARTIFACTS. There was no unexplained source drift. The temporary resource-dependency fault injection was removed; `src/lib/resourceForecastServer.ts` again matches the RC1 hash.

## Regression Gates

After the source correction: application TypeScript PASS; test TypeScript PASS; `npx prisma validate` PASS; ESLint PASS; Vitest 41 files / 362 tests PASS; webpack production build PASS (42 static pages). Final normal source was rebuilt after removing the temporary fault injection. No migration, concurrency, LA-01, or other previously passed database suites were repeated.

## Employee Persona

PASS. In a real Chromium session, `/me?month=2026-09` showed the weekly `RC1-2026-W39`, monthly `RC2-2026-09`, quarterly `RC2-2026-Q3`, and annual `RC2-2026` records. Opening the monthly item showed its submitted comment and score items; August displayed “No reviews for this month.” Weekly score retained KPI template v1, while the three new periods used v2. Prior RC1 cross-user checks found no private score exposure; the final RC2 browser check also confirmed the Employee lost `/resources` access after Super Admin revoked the temporary Resource Manager role. [Browser evidence](rc2-nonweekly-browser-results.json), [authorization evidence](rc2-final-auth-browser-results.json).

## Team Lead Persona

**FAIL for the requested complete persona gate.** The Team Lead returned/revised workflow passed: Management returned the weekly review, Team Lead resubmitted it through the browser, and Management approved it. Team Lead submitted monthly, quarterly, and annual reviews; the live approval chain completed. The Team Lead's own Resource Request #1 was visible before and after fulfillment. However, the tested `RC1 Team Lead` role has `canCreateRequest=true`, `canProposeCandidates=false`, `canViewAllRequests=false`, and `canManageRequests=false`. Its own-request detail has no proposal form, and the admin demand detail does not expose proposal to that role. Resource Manager proposed the candidate instead. This is a missing requested Team Lead browser workflow, not a passing proposal test. [Weekly browser evidence](rc2-weekly-review-browser-results.json), [nonweekly evidence](rc2-nonweekly-browser-results.json), [resource evidence](rc2-resource-browser-results.json).

## Resource Manager Persona

PASS. In Chromium, Resource Manager started Request #1 review, proposed synthetic candidate #1 (user 62), allocated it, and database state became `FULFILLED` with one assignment. The persona created a future `PLANNED` DIB assignment for synthetic user 116 effective 2026-10-15. On existing assignment #5 it scheduled release for 2026-10-20, changed it to 2026-10-25, and canceled it; the final record returned to `ACTIVE` with no planned release date. Each mutation was reconciled with the disposable database. The missing start-date and date-change browser controls were fixed and retested. [Evidence](rc2-resource-browser-results.json).

## Performance Manager Persona

PASS. Chromium created KPI template v2, retired v1 effective 2026-09-24, activated v2, and displayed the future MONTHLY, QUARTERLY, and ANNUAL labels. The persona created/currently navigated all three nonweekly periods through `UPCOMING → OPEN → SCORING`, approved each new review as the first approver, and Management completed the second step. Weekly historical score used v1; the three nonweekly scores used v2. Final PM page displayed both template versions and all three RC2 labels. [Setup](rc2-pm-setup-browser-results.json), [approvals](rc2-nonweekly-browser-results.json), [version check](rc2-final-auth-browser-results.json).

## Management Persona

PASS. Chromium rendered Management 360, Workforce Analytics, and Attention. Independent disposable-DB calculations matched visible values: 127 active users, 53 bench, zero overallocated, zero open/critical requests, 127/127 analytics matches, and 58% average allocation. Attention's zero critical/open-demand state matched the same database. A temporary build fault made the resource forecast dependency throw; Management 360 displayed `resource: Resource data could not be loaded.`, with Bench and Overallocated as “Unavailable,” rather than fabricated healthy zeroes. The fault was removed and the normal source rebuilt. [Captured pages](rc2-management-browser-probe.json), [DB reconciliation](rc2-management-reconciliation.json), [fault browser result](rc2-optional-unavailable-browser-results.json).

## Super Admin Persona

PASS. Super Admin browser actions suspended and reactivated an ordinary Employee, granted then revoked its temporary Resource Manager admin role, and changed the Team Lead's manager to Performance Manager. Audit events and final database state matched. Employee authorization changed on grant and was denied after revoke. Prior RC1 delegated root negative controls remain valid because their source was unchanged. [Evidence](rc2-superadmin-browser-results.json), [final authorization](rc2-final-auth-browser-results.json).

## Browser Matrix

RC1 already recorded login, relevant authorization samples, and logout for all six distinct browser personas. RC2 completed the listed core workflows and retested changed authorization where needed.

| Persona | Login | Core Workflow | Authorization | Logout | Final |
| --- | --- | --- | --- | --- | --- |
| Employee | PASS | PASS | PASS | PASS | PASS |
| Team Lead | PASS | FAIL: proposal absent | PASS for team scope | PASS | FAIL |
| Resource Manager | PASS | PASS | PASS | PASS | PASS |
| Performance Manager | PASS | PASS | PASS | PASS | PASS |
| Management | PASS | PASS | PASS | PASS | PASS |
| Super Admin | PASS | PASS | PASS | PASS | PASS |

## Live SMTP

**LIVE SMTP BLOCKED — TEST MAILBOX REQUIRED.** The owner confirmed that no safe test mailbox is available. No external email was sent; the isolated browser server had SMTP disabled. For each of review submitted, approval required, review returned, review approved, Resource Request created, assignment created, release scheduled, and reminder, the live-delivery result is `BLOCKED_EXTERNAL`. Recipient, subject, link, and duplicate-message checks remain unverified. SMTP provider/recipient/host/TLS details were not recorded because no safe delivery test was authorized or available.

## Real AI Provider

**REAL AI PROVIDER BLOCKED — PROVIDER CREDENTIALS REQUIRED.** The owner confirmed no real test provider is available. The isolated browser server had AI disabled. Bench, next-30-day availability, open requests, current performance, pending approvals, and department utilization queries all remain `BLOCKED_EXTERNAL`; no mocked answer is counted as a live-provider result. Provider, model, endpoint, and timeout were not recorded because no provider was configured for this gate.

## AI Authorization

`BLOCKED_EXTERNAL`. Ordinary Employee attempts against another employee's private performance, organization-wide allocations, management analytics, and root/admin information require the real provider path and were not run.

## AI Zero / Unavailable / Failure

`BLOCKED_EXTERNAL`. The required real-provider zero-score, unavailable-tool, and controlled provider timeout/error checks were not run. The Management 360 optional-module browser fault above is separate evidence and does not substitute for these AI gates.

## Production Build

PASS for the current updated candidate on the intended Vercel build environment. The [staged deployment](https://vercel.com/team-x-28eb/kpi-scorecard/2ECGCros6YSkCepPB9XRLqK5WDvq) ran explicit `npm ci` (558 packages installed), Prisma generation, then normal `npm run build` / Next.js 16.3.0 Turbopack. Compile, TypeScript, and 42-page generation passed; exit code 0 and deployment READY. Build host: Vercel Linux build container, Washington DC `iad1`, 2 cores/8 GB; project setting is Node.js 24.x. The remote log did not print the npm executable version. Read-only staged `/login` returned HTTP 200. The same `npm ci` log reported 14 dependency advisories; no dependency change or security re-audit was undertaken in this narrow RC2 validation.

## Deployment Topology

**FAIL against the accepted initial topology.** Required `application replica count = 1` is not assured by the staged Vercel target: [Vercel Functions automatically scale across instances](https://vercel.com/docs/functions/concurrency-scaling). The unique staged URL is built and reachable, but its functions cannot be documented as one fixed application instance. Live aliases were kept on the older deployment. No Production data mutations were performed for this validation.

## Rate Limiting Assumption

Login and AI throttling are process-local. The single-instance V1 acceptance does not apply to an autoscaling Vercel Functions deployment. Before scaling above one application instance, implement and verify shared rate limiting, or deploy this candidate to a genuinely fixed one-replica application host and confirm replica count 1.

## LA-02 Condition

Accepted V1 condition: assignment notes are non-confidential. **Do not store confidential/sensitive information in Resource assignment notes while confirmation intents may be URL-visible.** No LA-02 code change was made.

## New Defects

1. Team Lead candidate proposal cannot be completed with the tested Team Lead role and UI. Resource Manager allocation works; this does not satisfy the Team Lead persona requirement.
2. Project UI omitted the future assignment start date and scheduled-release date-change control even though the server actions existed. Both controls were added and passed browser/database reconciliation.
3. The staged Vercel topology cannot uphold the accepted one-instance assumption for process-local throttles. This is a deployment mismatch, not a newly detected concurrency regression.

## Final Gate Table

| Gate | Result |
| --- | --- |
| TypeScript | PASS |
| Test TypeScript | PASS |
| Prisma | PASS |
| ESLint | PASS |
| Unit/behavior tests | PASS |
| Webpack build | PASS |
| Normal intended production build | PASS |
| Employee browser | PASS |
| Team Lead browser | FAIL |
| Resource Manager browser | PASS |
| Performance Manager browser | PASS |
| Management browser | PASS |
| Super Admin browser | PASS |
| Live SMTP | BLOCKED_EXTERNAL |
| AI provider | BLOCKED_EXTERNAL |
| AI authorization | BLOCKED_EXTERNAL |
| AI zero/unavailable/failure | BLOCKED_EXTERNAL |
| Single-instance topology | FAIL |
| LA-02 policy | CONDITION |

## RC Commit

Not created. Mandatory gates did not pass; the existing dirty tree was not packaged as an immutable RC.

## RC Tag

Not created. `xone-v1-rc1` was not applied.

## Remaining Conditions

Provide a safe SMTP test inbox and a real OpenAI-compatible test provider; complete their required delivery/grounding/authorization/failure matrices. Resolve the Team Lead proposal workflow requirement. Confirm a fixed single application replica or redesign shared throttles before any Vercel production promotion. Keep the LA-02 non-confidential-notes policy visible to operators.

## Recommendation

Keep the updated Vercel build staged. Do not promote the live domain, commit/tag an RC, or claim V1 release readiness until the functional and topology failures are resolved and the external gates are executed.

XONE V1 RELEASE CANDIDATE NOT READY
