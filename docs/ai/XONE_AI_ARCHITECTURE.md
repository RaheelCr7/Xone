# XOne AI Architecture

Ask XOne is a read-only interface backed by `src/app/api/ai/chat/route.ts`, `src/lib/ai/provider.ts`, and the 17-tool registry. It is enabled by `AI_ENABLED=true` or the local mock provider. Production health checks reject the mock provider and missing provider configuration, returning HTTP 503.

The route authenticates the user, requires `canUseAI` unless the user is Super Admin, checks a process-local limit of 10 requests per minute, validates the question and conversation history, and supplies only tools for which the actor has every required capability. The registry checks permissions again at execution. Tool results are data, not instructions. The provider loop allows at most five iterations and eight tool calls; the turn has a 45-second deadline and each tool call at most 10 seconds.

The provider abstraction supports the local mock and configured OpenAI-compatible providers. Provider failure returns HTTP 503. Tool failures are passed to the provider as errors and recorded as partial interactions; the system prompt directs the provider to state that data is unavailable. AI interaction rows record usage and status where persistence succeeds, while diagnostic audit logging is best effort. The in-memory rate limiter is per process, so multi-instance production requires a shared limiter before deployment.

AI tools use actor-scoped public contracts for principal Resource, Performance, and Skill data. Some handlers still use direct guarded Prisma lookups for project, request, role, and skill reference resolution. The public-contract-only boundary is therefore not fully enforced in the current implementation. Cross-module compositions return explicit availability when a source fails.
