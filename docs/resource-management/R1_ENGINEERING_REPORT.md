# R1 Engineering Report — Resource Management Foundation

**Date:** 2026-09-19  
**Sprint:** R1  
**Status:** COMPLETE

---

## Implemented

### Database
- 3 new tables: `Project`, `ProjectTeam`, `ProjectResourceAssignment`
- 3 new enums: `ProjectStatus`, `AssignmentStatus`, `UtilizationStatus`
- 11 new boolean columns on `AdminRole` (all default `false`)
- Additive migration: `20260919141000_resource_management_foundation`

### Backend (8 new lib modules)
- `resourceAllocationMath.ts` — pure allocation logic (testable)
- `resourceAllocation.ts` — Prisma-backed allocation queries
- `resourceProjects.ts` — project CRUD + list/detail queries
- `resourceTeams.ts` — team CRUD + team-lead ownership checks
- `resourceAssignments.ts` — assignment CRUD + over-allocation detection
- `resourceReleases.ts` — schedule/cancel/change/bulk-release + upcoming releases
- `resourceBench.ts` — bench derivation from effective allocations
- `resourceBoard.ts` — allocation board aggregation + dashboard stats

### Server Actions (2 action files)
- `admin/projects/actions.ts` — createProject, updateProject, createTeam, updateTeam
- `admin/projects/[projectId]/actions.ts` — assignResource, editAssignment, scheduleRelease, cancelRelease, changeRelease, bulkRelease

### Frontend (6 new pages)
- `/admin/projects` — Projects list with table
- `/admin/projects/new` — New project form
- `/admin/projects/[projectId]` — Project detail (Overview + Resources tabs)
- `/resources` — Allocation Board (primary operational view)
- `/resources/bench` — Bench view
- `/resources/upcoming-releases` — Upcoming releases with availability-after
- `/resources/[userId]` — Resource detail with KPI integration

### Nav
- New "Resources" sidebar group (Allocation Board, Bench, Upcoming Releases)
- Updated Admin group with Projects tab
- Upcoming release count badge

### Cron
- `/api/cron/process-releases` — daily housekeeping for RELEASE_SCHEDULED → RELEASED
- Registered in `vercel.json` (06:00 daily)

### Permissions
- 11 new `AdminCapability` literals
- Server-side capability gates via `requireCapability`
- Team Lead ownership checks for release operations

---

## Database Migrations

**Migration:** `20260919141000_resource_management_foundation`

```sql
-- AdminRole: 11 new boolean columns (all DEFAULT false)
ALTER TABLE `AdminRole` ADD COLUMN `canViewProjects` BOOLEAN NOT NULL DEFAULT false, ...;

-- New tables
CREATE TABLE `Project` (...);
CREATE TABLE `ProjectTeam` (...);
CREATE TABLE `ProjectResourceAssignment` (...);

-- Indexes on all FK and query fields
```

**Rollback:** Prisma Migrate supports `prisma migrate resolve --rolled-back` for dev. Production rollback requires a reverse migration.

---

## Models Added

| Model | Table | Key Fields |
|---|---|---|
| Project | `Project` | id, projectCode (unique), name, clientName, description, projectManagerUserId, deliveryManagerUserId, startDate, expectedEndDate, actualEndDate, status |
| ProjectTeam | `ProjectTeam` | id, projectId, name, teamLeadUserId, description, active; unique(projectId, name) |
| ProjectResourceAssignment | `ProjectResourceAssignment` | id, projectId, projectTeamId, userId, projectRole, allocationPercentage, startDate, plannedReleaseDate, actualReleaseDate, status, assignedByUserId, releaseScheduledByUserId, releasedByUserId, releaseReason, notes |

---

## APIs Added/Changed

No REST API changes. All mutations use Next.js Server Actions (matching existing convention).

**Server Actions:**
- `createProjectAction`, `updateProjectAction`, `createTeamAction`, `updateTeamAction`
- `assignResourceAction`, `editAssignmentAction`
- `scheduleReleaseAction`, `cancelReleaseAction`, `changeReleaseAction`, `bulkReleaseAction`

---

## UI Added/Changed

| Route | Purpose | Capability Gate |
|---|---|---|
| `/admin/projects` | Project list | canViewProjects |
| `/admin/projects/new` | Create project | canCreateProjects |
| `/admin/projects/[projectId]` | Project detail + resources | canViewProjects |
| `/resources` | Allocation Board | canViewResources |
| `/resources/bench` | Bench view | canViewBench |
| `/resources/upcoming-releases` | Upcoming releases | canViewResources |
| `/resources/[userId]` | Resource detail + KPI | canViewResources or own record |

---

## Permissions Added

11 new capabilities in `AdminCapability` union:
- `canViewProjects`, `canCreateProjects`, `canEditProjects`, `canManageProjectTeams`
- `canViewResources`, `canViewAllResources`, `canAssignResources`, `canEditAssignment`
- `canScheduleRelease`, `canViewBench`

All default `false` in migration — existing AdminRoles retain their current permissions.

---

## Audit Actions Added

- `PROJECT_CREATED`, `PROJECT_UPDATED`
- `PROJECT_TEAM_CREATED`, `PROJECT_TEAM_UPDATED`
- `RESOURCE_ASSIGNED`, `RESOURCE_ASSIGNMENT_UPDATED`
- `RESOURCE_RELEASE_SCHEDULED`, `RESOURCE_RELEASE_CHANGED`, `RESOURCE_RELEASE_CANCELLED`, `RESOURCE_RELEASED`
- `RESOURCE_BULK_RELEASE_SCHEDULED`
- `RESOURCE_OVERALLOCATION_CONFIRMED`

All use existing `logAudit()` signature.

---

## Notification Events Added

- `RESOURCE_ASSIGNED` — notify resource
- `RESOURCE_RELEASE_SCHEDULED` — notify resource
- `RESOURCE_RELEASE_CHANGED` — notify resource
- `RESOURCE_RELEASED` — notify resource

All use existing `notify()` function.

---

## Allocation Calculation Design

**Centralized in:** `resourceAllocationMath.ts` (pure functions)

```
totalAllocation = sum(effective assignment allocationPercentage)

effective = startDate <= today
         AND status NOT IN (CANCELLED, RELEASED)
         AND (actualReleaseDate IS NULL OR actualReleaseDate > today)
         AND (plannedReleaseDate IS NULL OR plannedReleaseDate >= today)

0%        → BENCH
1-99%     → PARTIALLY_AVAILABLE
100%      → FULLY_ALLOCATED
>100%     → OVERALLOCATED

availableCapacity = max(0, 100 - totalAllocation)
```

**Why pure functions + no cached column:** Mirrors existing `scoreMath.ts`/`warningTypes.ts` pattern. Single source of truth. No stale cache risk. Unit-testable without Prisma mocking.

---

## Release Processing

### Query-Time Correctness (Source of Truth)
All utilization queries filter on `plannedReleaseDate >= today` directly. An assignment past its release date **stops contributing to capacity immediately**, regardless of cron status.

### Cron Housekeeping (Secondary)
`/api/cron/process-releases` runs daily at 06:00. It flips `RELEASE_SCHEDULED → RELEASED` and sets `actualReleaseDate`. This is for audit/display purposes only — **not** the mechanism that enforces capacity.

### Why This Design
If Vercel Cron fails or is delayed, the date-based filtering ensures:
- A resource released yesterday is correctly shown as available today
- Bench counts remain accurate
- Over-allocation detection works correctly

The cron is a cleanup mechanism, not a calculation dependency.

---

## Tests

| Category | Count | Status |
|---|---|---|
| Existing tests | 27 | PASS |
| Allocation math (pure) | 25 | PASS |
| Allocation scenarios | 12 | PASS |
| **Total** | **64** | **PASS** |

**Coverage areas:**
- Effective assignment date boundaries (8 tests)
- Total allocation computation (3 tests)
- Utilization status derivation (5 tests)
- Available capacity calculation (4 tests)
- Full summary computation (4 tests)
- Release date boundary semantics (4 tests)
- Over-allocation detection (2 tests)
- Multiple concurrent assignments (2 tests)
- Edge cases — PLANNED, CANCELLED, 0% allocation (4 tests)

---

## Quality Gates

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | PASS |
| ESLint | PASS (1 pre-existing error in SearchableSelect — unrelated) |
| Tests | 64/64 PASS |
| Build (`next build`) | PASS — 22 routes compiled |

---

## KPI Regression

**Existing KPI functionality validated by:**
- Build compiles with zero new type errors in KPI paths
- No KPI model, service, or scoring code was modified
- `getPersonalPerformance`, `computeWarningStatus`, `scoreMath` — all imported and reused as read-only
- Resource detail page displays existing KPI trend and status alongside allocation data
- 27 existing tests continue to pass

**No KPI regressions introduced.**

---

## Known Limitations

1. **No bulk-release UI button yet** — action exists server-side but UI is per-assignment only
2. **No project edit form on detail page** — updateProjectAction exists; UI uses display-only cards
3. **Team management UI is minimal** — add team form only; no inline editing of team lead
4. **No CSV export** for resource allocations (can be added in R2)
5. **Allocation board is server-rendered** — no client-side column sorting/filtering yet
6. **No date-range filter** on Allocation Board (always shows "today")

---

## Significant Files Changed

| File | Change |
|---|---|
| `prisma/schema.prisma` | New models, enums, AdminRole columns |
| `prisma/migrations/20260919141000_*/migration.sql` | Migration |
| `src/generated/prisma/client.ts` | Regenerated client |
| `src/lib/auth.ts` | 11 new AdminCapability literals |
| `src/lib/adminNav.ts` | Projects tab added |
| `src/lib/notificationEvents.ts` | 4 new events |
| `src/components/Nav.tsx` | Resources sidebar group |
| `src/lib/resourceAllocationMath.ts` | NEW — pure allocation logic |
| `src/lib/resourceAllocation.ts` | NEW — Prisma-backed allocation queries |
| `src/lib/resourceProjects.ts` | NEW — project services |
| `src/lib/resourceTeams.ts` | NEW — team services |
| `src/lib/resourceAssignments.ts` | NEW — assignment services |
| `src/lib/resourceReleases.ts` | NEW — release services |
| `src/lib/resourceBench.ts` | NEW — bench derivation |
| `src/lib/resourceBoard.ts` | NEW — board aggregation |
| `src/app/admin/projects/page.tsx` | NEW — projects list |
| `src/app/admin/projects/new/page.tsx` | NEW — create project |
| `src/app/admin/projects/actions.ts` | NEW — project/team actions |
| `src/app/admin/projects/[projectId]/page.tsx` | NEW — project detail |
| `src/app/admin/projects/[projectId]/actions.ts` | NEW — assignment/release actions |
| `src/app/resources/page.tsx` | NEW — allocation board |
| `src/app/resources/[userId]/page.tsx` | NEW — resource detail |
| `src/app/resources/bench/page.tsx` | NEW — bench view |
| `src/app/resources/upcoming-releases/page.tsx` | NEW — upcoming releases |
| `src/app/api/cron/process-releases/route.ts` | NEW — release cron |
| `vercel.json` | New cron entry |
| `src/lib/resourceAllocationMath.test.ts` | NEW — 25 tests |
| `src/lib/resourceAllocation.test.ts` | NEW — 12 tests |

---

## Recommended R2

**Team Lead Resource Requests + Resource Demand Management**

- TL submits a resource request (headcount, role, skills, dates)
- Resource manager reviews demand pool and matches against bench
- Approve/reject workflow with notifications
- Convert approved request into a ProjectResourceAssignment
- Demand forecasting dashboard (open requests vs. bench trends)
