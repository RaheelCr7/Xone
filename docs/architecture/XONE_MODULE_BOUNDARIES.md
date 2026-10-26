# XOne Module Boundaries

## Architecture Overview

XOne is a modular monolith. Each business module owns its domain logic and exposes public contracts for other modules.

```
                CORE
              /      \
             /        \
    PERFORMANCE      RESOURCES
             \        /
              \      /
             INSIGHTS
                 |
               AI
```

## Module Ownership

### Core Module
**Owner:** XOne Platform  
**Entities:** User, Department, Role (StaffRole), AdminRole  
**Services:** auth, session, auditLog, email, hierarchy, prisma  
**Consumers:** All modules

### Performance Module
**Owner:** Performance Domain  
**Entities:** Kpi, KpiTemplate, KpiTemplateItem, ReviewPeriod, WeeklyScore, ScoreItem, ApprovalStep, PerformanceEvidence, ScoringPolicy  
**Public Contract:** `src/lib/performance/public.ts`  
**Services:** scoring, scoreMath, dashboard, warnings, warningTypes  
**Consumers:** AI, Insights, Resource Management (read-only)

### Resource Management Module
**Owner:** Resource Management Domain  
**Entities:** Project, ProjectTeam, ProjectResourceAssignment, ResourceRequest, ResourceRequestCandidate, ResourceRequestSkill, ResourceNote  
**Public Contract:** `src/lib/resource/public.ts`  
**Services:** resourceAllocation, resourceAssignments, resourceBench, resourceBoard, resourceCandidates, resourceCapacity, resourceForecast, resourceImport, resourceProjects, resourceReleases, resourceRequests, resourceSkills, resourceTeams  
**Consumers:** AI, Insights, Performance (read-only)

### Skill Module (Shared Capability)
**Owner:** Shared / Resource Management  
**Entities:** Skill, UserSkill  
**Public Contract:** `src/lib/skill/public.ts`  
**Services:** resourceSkills, resourceSkillMatch  
**Consumers:** Resource Management, HR (future), Engineering (future), AI

### Project Foundation
**Owner:** Project Foundation  
**Entities:** Project reference; the Resource service currently performs project mutations  
**Public Contract:** `src/lib/project/public.ts`  
**Services:** resourceProjects  
**Consumers:** Resource Management, AI, Finance (future), Engineering (future)

### AI Module
**Owner:** AI Domain  
**Entities:** AIInteraction  
**Public Contract:** `src/lib/ai/toolRegistry.ts`  
**Services:** ai/provider, ai/rateLimit, ai/toolRegistry  
**Consumers:** AskXOne UI

## Dependency Rules

### Allowed Dependencies
- Performance → Core
- Resource Management → Core, Skill, Project Foundation
- AI → Core, Performance (public), Resource (public), Skill (public), Project (public)
- Insights → Performance (public), Resource (public), Skill (public), Project (public)

### Current boundary exceptions

The actor-aware batch contracts are used by Management 360, Team Lead 360, cross-module analytics, and Attention. These compositions still use direct Prisma reads for cross-domain join data such as teams, pending review counts, and demand. Some AI tools also perform direct guarded lookups. A strict public-contract-only boundary is therefore a target, not a property of the current code.

## Public Contracts

### Performance Public (`src/lib/performance/public.ts`)
- `getPerformanceSummary(userId)` → PerformanceSummary
- `getTeamPerformance(scopeUserIds)` → TeamPerformanceEntry[]
- `getPerformanceHistory(userId)` → PerformanceHistoryEntry[]
- `getPendingPerformanceReviews(managerId)` → number
- `getPerformanceWarnings(scopeUserIds)` → Map<userId, WarningStatus>
- `getAuthorizedPerformanceSummaries(actor, userIds)` → bounded actor-scoped Map<userId, PerformanceSummary>

### Resource Public (`src/lib/resource/public.ts`)
- `getResourceContext(userId, date?)` → ResourceContext
- `getResourceAvailability(userId, date?)` → { totalAllocation, availableCapacity, status }
- `getResourceAssignments(userId)` → ResourceAssignmentRef[]
- `getUpcomingResourceReleases(scopeUserIds, daysAhead?) → releases[]
- `getResourceCapacitySummary(scopeUserIds)` → capacity summary
- `getResourceHistory(userId)` → ResourceHistoryEntry[]
- `getAuthorizedResourceContexts(actor, userIds, date?)` → bounded actor-scoped Map<userId, ResourceContext>
- `getAuthorizedReleaseBenchRisks(actor, userIds)` → bounded actor-scoped release risks

### Skill Public (`src/lib/skill/public.ts`)
- `getUserSkills(userId)` → UserSkillView[]
- `searchUsersBySkill(params)` → users[]
- `getSkillSummary()` → SkillSummary[]
- `getAuthorizedUserSkillsBatch(actor, userIds)` → bounded actor-scoped skills

### Project Reference (`src/lib/project/public.ts`)
- `getProjectReference(projectId)` → ProjectReference
- `searchProjectReferences(params?)` → ProjectReference[]
- `getProjectsForUser(userId)` → project assignments[]

## Future Module Compatibility

### HR (future)
- References: User.id, StaffRole
- Can add: EmployeeProfile, EmploymentDetails, Grade, JoiningDate, Leave, Compensation
- Must NOT: Replace User, own StaffRole

### Projects (future)
- References: Project.id (stable)
- Can add: Milestones, RAID, Deliverables, Status Reports, Change Requests
- Must NOT: Migrate Project.id, break Resource assignments

### Engineering (future)
- References: User, Project, Team, Skill
- Consumes: Public contracts only

### Finance (future)
- References: Project, Resource allocation
- Consumes: Public contracts only

### Sales (future)
- References: Project (for handoff)
- Must NOT: Depend on Resource Management internals

### Documents (future)
- References: User, Project, Department
- Consumes: Core entities only

---

## Final v1 Module Map

```
XOne v1
├── Core
│   ├── User (identity)
│   ├── Department
│   ├── Role (StaffRole)
│   ├── AdminRole (permissions)
│   ├── AuditLog
│   ├── Notification
│   └── Session/Auth
│
├── Performance
│   ├── Kpi (template items)
│   ├── KpiTemplate (versioned)
│   ├── ReviewPeriod
│   ├── WeeklyScore
│   ├── ScoreItem (snapshot)
│   ├── ApprovalStep
│   ├── ScoringPolicy
│   └── PerformanceEvidence
│
├── Resource Management
│   ├── Project
│   ├── ProjectTeam
│   ├── ProjectResourceAssignment
│   ├── ResourceRequest
│   ├── ResourceRequestCandidate
│   ├── ResourceRequestSkill
│   └── ResourceNote
│
├── Skills (Shared)
│   ├── Skill
│   └── UserSkill
│
├── Insights (Composition)
│   ├── teamLead360.ts
│   ├── management360.ts
│   ├── crossModuleAnalytics.ts
│   └── attentionCentre.ts
│
└── AI
    ├── provider.ts
    ├── toolRegistry.ts (17 tools)
    ├── AIInteraction
    ├── rateLimit.ts
    └── chat/route.ts
```

## Attention Centre

The Attention Centre (`/attention`) is a composition layer that aggregates authorized attention items from all enabled modules:

- **Resource:** overallocation and release-to-bench risk
- **Performance:** warning status
- **Demand:** critical requests, unmet demand
- **Approval:** pending approvals

Each item links to the authoritative detail screen. No business logic is duplicated.

Cross-module compositions return explicit AVAILABLE, PARTIAL, or UNAVAILABLE status. Data from a failed module is not presented as a healthy zero.

## Enforcement (since the Phase 4 cleanup, October 2026)

- `eslint.config.mjs` forbids `prisma.projectResourceAssignment` in `src/app/**` (pages, actions, routes), except under
  `src/app/resources/**`, which is the Resource module's own UI. App code reads allocation facts through
  `src/lib/resource/public.ts` (`getLiveAllocation`, `getAllocationByUser`, `getProjectNamesByUser`, …) or a service in
  `src/lib/resource/`.
- Resource services live in `src/lib/resource/`. The old `src/lib/resource*.ts` paths are one-line re-exports kept for one
  release so that nothing breaks while imports are moved; new code imports from `@/lib/resource/<service>`.
- Libraries outside the module that still read the assignment table directly (insights, leave visibility, reporting,
  project scope) are the "current boundary exceptions" above; they are the next candidates for public-contract functions.
- `knip` (`npm run knip`) reports unused files and exports; run it before a release and delete what it finds.
