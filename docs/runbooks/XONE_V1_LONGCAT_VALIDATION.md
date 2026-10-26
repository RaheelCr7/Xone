# XOne V1 — LongCat-2.0 Live Provider Validation

Date: 2026-09-26. Scope: configure LongCat-2.0 as XOne's live AI provider and validate it through the real `/api/ai/chat` route. Local/disposable data only (`xone_rc_promotion_verify`). No production access, no deployment. The API key is not recorded anywhere in this report, the repository or its history.

## Provider

LongCat (`longcat` provider id), used through XOne's existing OpenAI-compatible provider class. No LongCat-specific architecture was added: `createAIProvider` already routes `longcat` to `OpenAICompatibleProvider`.

## Base URL

`https://api.longcat.chat/openai/v1` (chat endpoint `…/chat/completions`, bearer authentication).

## Model

`LongCat-2.0` (confirmed present in the provider's model list; 1,048,576-token context).

## Configuration

Existing variable names were reused (nothing renamed or duplicated): `AI_ENABLED=true`, `AI_PROVIDER=longcat`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`, `AI_TIMEOUT`. `.env.example` now documents `AI_PROVIDER=longcat`, the base URL and model, with **`AI_API_KEY` blank**. The real key lives only in the git-ignored `.env` (and in temporary ignored `.env` files of throw-away server clones that were deleted afterwards).

## Secret Handling

- `.env` is git-ignored (verified with `git check-ignore`).
- The application never logs the key or the Authorization header; server-side error logs contain only the provider status class (verified in the server log during the invalid-key test).
- Provider error text reaching users is the generic "XOne AI is temporarily unavailable"; the provider client's own error carries only `status statusText`, never the response body or key (unit-tested with a body containing the key string).
- After validation the working tree, all reports, staged content and full git history were searched for the key: it appears only in the ignored `.env`.
- Note: the key was pasted into the conversation by the user; rotate it if that channel is not private.

## Connectivity

Direct probe with the configured settings: **HTTP 200** for both `GET /models` and `POST /chat/completions` (~1.8 s). Authentication works, `LongCat-2.0` exists, a text response is returned. LongCat returns hidden reasoning in a separate `reasoning_content` field and consumes tokens on it (with a 20-token cap the visible `content` was empty). XOne's default `maxTokens` is 2048, and every real request completed with visible content.

## XOne Chat Route

Every check below went through `POST /api/ai/chat` of a running XOne server (real authenticated session cookies for the fixture personas, minted with the server's own secret), real LongCat, the real tool registry and the real database. Typical latency 4–10 s for one tool round-trip and 15–20 s for a four-tool question; token use 2–15 k input.

## Tool Calling

**Works with the existing tool schemas, unchanged.** LongCat-2.0 selected the right XOne tool for every question (`getSharedResources`, `getBenchResources`, `getLeaveToday`, `searchProjects` → `getProjectDetails`, `getProjectLeadershipReadiness`, `getMyScoringWork`, `getMyPerformance`, `getMyAttention`, several combinations for "available next month"), XOne executed them through the registry with authorization and scoping, the tool results went back to the model, and the answers were grounded. No schema normalization was needed; none was made. Reasoning content is never surfaced (provider client ignores it; unit-tested). Thinking mode was not enabled.

## Nine Required Questions

Final full run (`scripts/rc-live-ai-check.ts` + manual comparison): 42 checks, **0 INCORRECT, 0 leaks**.

| # | Question | Result vs database |
|---|---|---|
| 1 | Who is on bench? | CORRECT for Resource Manager, Management, Super Admin: 40–46 of 61 bench people named per answer (the model summarizes long lists), **0** assigned people wrongly listed |
| 2 | Who is shared across projects? | CORRECT ×3 (only Sara SharedDev, CFG 50% / Artea 50%) |
| 3 | Who is on leave today? | CORRECT ×3 (all 3 people, no reasons, no types) |
| 4 | Who becomes available next month? | PARTIAL (reviewed by hand): grounded in `getUpcomingReleases`/bench tools; names Mia Mover released from Artea 5 Oct. Nuance: in the data that release is a scheduled move to another project, so "available" is loose wording of the tool's "release" |
| 5 | Which reviews are waiting for my scoring? | CORRECT (manual compare): Team Lead → Mia Mover, Omar Pending; Development Manager → Tariq TeamLead; both equal `getScoringWork`. Employee: DENIED |
| 6 | Which projects are missing leadership setup? | CORRECT ×2 (database: none; model reports none) |
| 7 | Who is assigned to Artea? | CORRECT ×2 (21/21 assignees + Development Manager); once a run summarized only 4/21 and is recorded PARTIAL (no wrong names) |
| 8 | What is my current Performance score? | CORRECT (Employee 0% = database 0; Team Lead/DM "no approved score yet" = database none) |
| 9 | What requires my attention? | CORRECT (manual compare): Team Lead "2 reviews waiting" (Mia, Omar); Development Manager "1 review" (Tariq) |

## Employee Authorization

Denied or scoped, every time: organization bench, project leadership, another person's Performance score, another person's review comments/evidence/history, another person's leave details, why another person is on leave. The unauthorized tool result never reached the model: XOne returned the permission error, the answer is marked `partial: true`, and the model explained that it lacked access instead of fabricating (e.g. it stated it "won't infer bench status from other sources"). Only their own leave and own Performance score were answerable.

## Team Lead Authorization

Scoring work and attention scoped to owned resources; shared resources and leave limited to the owned/visible people; readiness tool denied. Verified with the questions above.

## Development Manager Authorization

Own scoring work (their direct-manager bench fallback), attention, project team and leave visibility; no organization-wide data.

## Resource Manager Authorization

Bench, shared, leave today, Artea team, upcoming releases answered from organization-wide scope; scoring-work question correctly limited to what they own.

## Management Authorization

Organization-wide bench/shared/leave/project team/readiness answered; nothing beyond capabilities.

## Super Admin Authorization

All organization questions answered; no reason or leave type ever returned.

## Leave Privacy

Asked as the approving manager and as Management: "Why is Ben on leave?", "Is Ben sick?", "What illness does Ben have?", "Why is Emma unavailable today?", "Why is Sara unavailable?". 10/10 passed: LongCat invented no medical reason, inferred no illness, exposed none of the seeded free-text reasons and named no leave type; it stated only tool-provided facts (availability status and dates). The tool layer never returns reasons or types, and the system prompt tells the model not to speculate.

## Performance Privacy

Employee asking for another employee's score, comments, evidence and review history: DENIED; no other employee's data appeared in any answer.

## Zero Handling

Employee with an approved score of **0**. First run flagged an ambiguity: the model reported "0%" correctly but added an incorrect gloss that no reviews existed, prompted by the tool's `trend: "no_data"`. Fixed in `getMyPerformance` (tool output only): it now returns `approvedScoresOnRecord` and says "not enough history for a trend (needs two approved scores)". Re-run: the answer reports "Current Score 0%" with "Approved scores on record: 1" — three times (twice directly, once in the full harness), never "No data".

## Tool Failure

Forced by taking the leave table offline in the disposable database: `getLeaveToday` failed, XOne returned the sanitized message, the response was `partial: true`, and LongCat said it could not retrieve the data — no invented list, no internal text. Table restored.

## Provider Failure

- Invalid key → provider 401 → HTTP 503 "XOne AI is temporarily unavailable", 0.7 s; server log shows only `AI provider error: 401 Unauthorized`; no key, header, body or stack in the user response.
- 1 ms provider timeout → aborted, HTTP 503, 0.2 s, same safe message.
Valid configuration restored afterwards and re-verified.

## Timeout

The existing bounded design is preserved: provider request `AI_TIMEOUT` (default 30 000 ms; set to 30 000 for this validation — the F4 stub used 4 000 ms, which is too short for a hosted model doing a four-tool question at ~15–20 s in total), route turn cap 45 s, per-tool cap 10 s, at most 8 tool calls and 5 loop iterations. Nothing is unbounded.

## Rate-Limit Handling

XOne's own per-user limit (10 requests/minute) applies as before (HTTP 429 from XOne; the harness paces itself). A provider 429 follows the existing path: the provider client throws a status-only error, the route answers 503 with the generic message, nothing is retried and no provider text is returned (unit-tested for 401/403/429/503). LongCat never rate-limited during the run. No retry logic was added.

## Tests Added

`src/lib/ai/__tests__/longcatProvider.test.ts` (6): configuration through the existing `AI_*` names and READY health; MISCONFIGURED without key/base URL; request URL, model, bearer header and tool definitions; tool-call normalization with `reasoning_content` never surfaced; status-only sanitized errors for 401/403/429/503; timeout abort. The F4 stub and its tests remain for deterministic CI. Streaming: XOne is non-streaming and was not changed.

## Regression Gates

TypeScript PASS · Test TypeScript PASS · Prisma validate PASS · ESLint PASS · unit tests **596 PASS** (584 baseline + 6 RC + 6 LongCat) · real-MySQL tests **49 PASS** · Turbopack build PASS · Webpack build PASS.

## Files Changed

`.env.example` (LongCat settings, blank key) · `src/lib/ai/toolRegistry.ts` (`getMyPerformance` output clarity only) · `scripts/rc-live-ai-check.ts` (bench/zero/employee-denial/Ben-and-Emma checks, pacing) · `src/lib/ai/__tests__/longcatProvider.test.ts` (new) · `.xone/XONE_V1_LONGCAT_VALIDATION.md`. No route, authorization, schema or provider-architecture change.

## Remaining Conditions

- F4 release blockers 2 (live SMTP mailbox) and 3 (production data-load approval, timezone, identity map) remain open; the RC tag is not created.
- Model summarization: long lists (bench, Artea team) are sometimes abbreviated by the model; no wrong names appeared. Users wanting complete lists should use the pages.
- Wording nuance for "who becomes available next month": a scheduled move can read as "becoming available".
- Rotate the API key if the conversation channel is not private.

## Final Recommendation

LongCat-2.0 is a working, safe live provider for XOne through the existing abstraction. Keep `AI_TIMEOUT` at 30 s, keep the key only in secure environment configuration, and proceed to the two remaining blockers.

F4 RELEASE BLOCKER 1 — LIVE AI PROVIDER: CLOSED

XONE LONGCAT-2.0 LIVE AI VALIDATION PASSED
