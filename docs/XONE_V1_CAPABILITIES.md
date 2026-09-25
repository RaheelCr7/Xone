# XOne v1 Capabilities

**Version:** 1.0  
**Date:** 2026-09-23  
**Status:** Local implementation; disposable-database migration verification remains outstanding

---

## Core

- User management (identity, authentication, sessions)
- Department organization
- Staff Role management
- Manager hierarchy (self-referential reportsTo)
- Admin Roles with granular capabilities
- Permission system (capability-based)
- Audit logging (append-only trail)
- Notification infrastructure (in-app + email)
- Cron job infrastructure (reminders, release processing)

---

## Performance / KPI Management

- KPI definitions per Staff Role
- KPI template versioning with effective dating
- Flexible review cycles (WEEKLY, MONTHLY, QUARTERLY, ANNUAL)
- Review period management (UPCOMING → OPEN → SCORING → APPROVAL → CLOSED)
- Manager scoring with weighted KPI calculation
- Multi-step approval workflow
- Performance warnings (threshold-based, consecutive periods)
- Performance history and trends
- Structured review comments (what went well, improvement areas, next focus)
- Employee acknowledgement
- KPI evidence support (cross-module references)
- KPI types: MANUAL, HYBRID, SYSTEM (architecture)
- Calibration view (scoring distribution analysis)
- Performance 360 (integrated person view)

---

## Resource Management

- Project management (lightweight)
- Project teams with Team Lead assignment
- Resource assignments with allocation percentages
- Allocation calculations (centralized, effective-date based)
- Bench derivation (0% allocation)
- Partial availability, full allocation, over-allocation detection
- Scheduled releases with date-based effectiveness
- Resource requests (TL demand workflow)
- Candidate matching (deterministic scoring: Skill×0.6 + Availability×0.3 + Role×10)
- Skills matrix (35+ skills, proficiency levels, experience)
- Resource forecasting (7/30/60/90 day horizons)
- Future bench and future overallocation detection
- Project release risk identification
- Demand aging and pipeline tracking
- Bulk release scheduling in the project workflow; assign/transfer batch services are internal support
- CSV import services for employees, projects, assignments, and skills (internal support; no admin import page)
- CSV export formatters for allocation, bench, releases, requests, and skills (internal support; no Resource export route)

---

## Analytics

- Cross-module filtered analytics (Resource + Performance + Skill + Project)
- Department/Role/Project/Team Lead breakdowns
- Combined result tables with permission-aware columns
- Forecast horizons (7/30/60/90 days) and date-aware filtering in the analytics service
- Sorting and pagination
- Permission-safe Performance report exports

---

## XOne AI

- 17 unique AI tools across all domains
- Provider abstraction (Mock, OpenAI, Anthropic, LongCat, Gemini)
- Tool registry with duplicate detection
- Permission-enforced tool execution
- Row-level scope enforcement
- AI interaction logging (user, question, tools, tokens, duration)
- Process-local rate limiting (10 req/min)
- Tool call limits (5 provider iterations, 8 total tool calls)
- Timeout protection (45s turn, 10s per tool)
- Tool-output-as-data instruction and route-level authorization checks
- Production fail-closed (no mock in production)
- Contextual AI (page context passing)
- Person 360, Team Lead 360, Management 360, Attention tools

---

## Personas

| Persona | Access |
|---------|--------|
| Employee | Own data only |
| Team Lead | Team-scoped Resource + Performance |
| Resource Manager | Broad Resource access, no auto Performance |
| Performance Manager | Broader Performance, no auto Resource mutation |
| Admin | Full access |
| Super Admin | Unrestricted |

---

## Permissions

- Capability-based (AdminRole boolean flags)
- 40+ distinct capabilities across all modules
- Row-level scope enforcement (self → team → admin)
- Separate Performance and Resource permission domains
- AI tools enforce same permissions as UI

---

## Public Module Contracts

| Module | Contract | Functions |
|--------|----------|-----------|
| Performance | `performance/public.ts` | Actor-scoped single-user and bounded batch summaries, history, warnings |
| Resource | `resource/public.ts` | Actor-scoped contexts, release risks, capacity, history |
| Skill | `skill/public.ts` | Actor-scoped skills and bounded batch lookup |
| Project | `project/public.ts` | 3 functions |

---

## Future Extension Model

XOne is designed for future module addition:

| Future Module | Integration Point |
|---------------|------------------|
| HR | User.id → EmployeeProfile |
| Projects | Project.id → full Project Management |
| Engineering | User, Project, Team, Skill consumption |
| Finance | Project, Resource reference |
| Sales | Project creation |
| Documents | User, Project, Department reference |
| Timesheets | User, Project reference |

Each future module:
1. Creates public service in `src/lib/{module}/public.ts`
2. Registers AI tools in `src/lib/ai/toolRegistry.ts`
3. Enforces module-specific permissions
4. Does NOT modify existing module internals

---

## Known Limitations

- Local-only operation (not deployed)
- Production AI requires explicit configuration; the mock provider is rejected in production
- Database migration execution has not been verified against a disposable database
- AI and login rate limiting is process-local and needs a shared store for multi-instance deployment
- No HR module
- No full Project Management (milestones, RAID, deliverables)
- No Timesheets
- No Finance module
- No Sales module
- No Engineering module
- No Documents module
- No payroll/compensation
- No leave management
- No OKRs
- No calibration auto-intervention
- No review period automation (manual opening/closing)
- Template and review-period controls are located on the Staff Roles & KPIs admin page
- No saved filter views
- No attention read/dismiss persistence
