# Resource Management — Codebase Analysis

**Date:** 2026-09-19  
**Scope:** Pre-implementation analysis for Resource Management (RM) feature set  
**Status:** ANALYSIS ONLY — no implementation performed

---

## 1. Executive Summary

XOne is a Next.js 16 application backed by MariaDB via Prisma 7, modelling a weekly KPI scoring workflow over a self-referential `reportsTo` employee hierarchy. The codebase is well-structured with clear separation: pure logic in `src/lib/*`, server actions in `src/app/**/actions.ts`, and client-isolated chart components in `src/components/*`.

**Key finding:** The existing `User` entity is a suitable single identity anchor for Resource Management. There is no existing Project, Resource, Allocation, or Bench concept — all net-new. The permission system (`AdminRole` capabilities + `hasCapability` gates) is extensible by adding new capability strings. The audit and notification systems are generic enough to absorb new event types. The cron/scheduler infrastructure (`/api/cron/reminders`) provides the pattern for a future release-processing job.

**Risk level overall: MEDIUM.** The main risk is migration complexity — introducing allocation tables against a live User table that existing KPI, approval, audit, and notification flows all depend on. No breaking changes to existing behaviour are required if RM is added as new tables + new routes only.

---

## 2. Current Technology Stack

| Layer | Technology | Version |
|---|---|---|
| Framework | Next.js (App Router, RSC) | 16.3.0 |
| React | React / React DOM | 19.2.8 |
| Database | MariaDB / MySQL | — |
| ORM | Prisma (driver-adapter) | 7.9.1 |
| Auth | HMAC cookie sessions + bcrypt | — |
| Styling | Tailwind CSS | 4 |
| Charts | Recharts | 3.10.1 |
| Email | Nodemailer | 9.0.5 |
| Dates | date-fns | 4.4.0 |
| Tests | Vitest | 4.1.10 |
| Lint | ESLint + eslint-config-next | 9 / 16.3.0 |
| TypeScript | TypeScript | ^5 |
| Deploy | Vercel (serverless, cron) | — |

---

## 3. User / Employee Architecture

### 3.1 Authoritative Entity

**Entity:** `User` (Prisma model → `users` table)

| Property | Prisma Field | Type | Notes |
|---|---|---|---|
| Primary key | `id` | `Int` | Auto-increment |
| Full name | `fullName` | `String` | — |
| Username | `username` | `String` (unique) | Login credential |
| Password | `passwordHash` | `String` | bcrypt, 12 rounds |
| Admin flag | `isAdmin` | `Boolean` | Root Super Admin when `roleId` null |
| Active flag | `isActive` | `Boolean` | Soft delete / removed from org |
| Suspended | `isSuspended` | `Boolean` | Temporary lockout, distinct from inactive |
| Email | `email` | `String?` (unique) | Notifications target |
| Phone | `phoneNumber` | `String?` | — |
| Profile image | `profileImage` | `Bytes?` (LongBlob) | Stored in DB |
| MIME type | `profileImageMimeType` | `String?` | — |
| Department | `departmentId` → `Department` | relation | Nullable |
| Staff role | `roleId` → `Role` | relation | Nullable for Super Admin |
| Admin role | `adminRoleId` → `AdminRole` | relation | Capability grants |
| Manager | `reportsToId` → `User` (self-relation) | relation | Defines hierarchy |
| Timestamps | `createdAt`, `updatedAt` | `DateTime` | — |

### 3.2 Lifecycle

```
Create → isActive=true, isSuspended=false
Suspend → isSuspended=true (keeps hierarchy, blocks login)
Reactivate → isSuspended=false
Deactivate → isActive=false (removed from org; direct reports become orphans)
```

**Profile page:** `/profile` (`src/app/profile/page.tsx`) — user edits own name, email, phone, image. Admin-managed fields (role, reportsTo, department) are read-only here.

### 3.3 Answer — Can User serve as the Resource identity?

**Yes.** The `User` entity already carries everything a Resource record needs to reference: identity, role, department, manager, active status, and the full scoring history. A `ProjectResourceAssignment` table should reference `userId` as a foreign key. No duplicate employee/resource master is needed.

**Caveat:** Resource Management needs additional attributes (allocation %, planned release date, team-lead role, partial-availability flag). These belong on the **assignment** table, not on `User` directly — a single user may hold different allocations on different projects.

---

## 4. Organization Architecture

| Entity | Prisma Model | Key Fields | Purpose |
|---|---|---|---|
| Department | `Department` | `id`, `name` (unique) | Org grouping |
| Staff Role | `Role` | `id`, `name` (unique), `isTopOfHierarchy`, `warningPolicyApplies`, `notificationsEnabled` | KPI ownership + warning/notification flags |
| Admin Role | `AdminRole` | `id`, `name`, 8 boolean capabilities | Admin-panel permission grants |
| Manager | `User.reportsToId` | self-relation | Reporting hierarchy (tree) |
| — | — | — | — |

**Reporting hierarchy:** Self-referential `reportsTo` on `User`. The tree is walked in `src/lib/hierarchy.ts` (`getApprovalChain`, `getAllDescendants`, `getVisibleScopeUserIds`). Top-of-hierarchy roles (`isTopOfHierarchy=true`) see everyone in scope.

**Reusable Team concept:** There is no `Team` model. The closest approximation is the subtree under a manager — `getAllDescendants(userId)` computes it dynamically. The analytics page derives "teams" as direct-reports-of-top-of-hierarchy plus their descendants.

**Conclusion:** No reusable `Team` entity exists. "Project team" and "Team Lead" must be new models.

---

## 5. KPI / Performance Integration Points

| Concept | Location | How to Read |
|---|---|---|
| KPI entities | `Kpi` model, `roleId` FK | `prisma.kpi.findMany({ where: { roleId } })` |
| Weekly scores | `WeeklyScore` model, unique on `(targetUserId, isoWeek)` | Filter `status: "APPROVED"`, order `isoWeek desc` |
| Score items | `ScoreItem` snapshot per KPI | `weeklyScore.scoreItems` |
| Weighted average | `computeWeightedAverage` in `src/lib/scoreMath.ts` | Pure function, already exported |
| Performance status | `computeWarningStatus` → `deriveWarningStatus` | ON_TRACK / CAUTION / REVIEW_TRIGGERED / NO_DATA |
| Trend | `getPersonalPerformance` in `src/lib/dashboard.ts` | 12-week trend + top-5 improvement areas |

### 5.1 Safest KPI Integration for a Resource Screen

**Do not duplicate KPI logic.** Instead:

1. **Latest KPI score:** `prisma.weeklyScore.findFirst({ where: { targetUserId, status: "APPROVED" }, orderBy: { isoWeek: "desc" } })` → read `averagePercent`.
2. **Previous KPI score:** same query with `skip: 1`.
3. **Trend:** reuse `getPersonalPerformance(userId)` from `src/lib/dashboard.ts` — returns `weeklyTrend` (12 points) and `improvementAreas` (top 5).
4. **Status:** reuse `computeWarningStatus(userId, role.warningPolicyApplies)` from `src/lib/warnings.ts`.

All four reads are independent of allocation. The Resource screen composes them as read-only panels.

---

## 6. Permission Architecture

### 6.1 Existing Mechanism

- **Super Admin:** `isAdmin=true`, `roleId=null` — bypasses all capability checks (`isSuperAdmin` in `src/lib/auth.ts`).
- **Staff Admin:** `AdminRole` assigned → boolean capabilities checked via `hasCapability(user, cap)`.
- **Capability type:** `AdminCapability` union in `src/lib/auth.ts`.
- **Gates:** `requireCapability(cap)`, `requireAnyCapability(caps[])` — redirect to `/` on failure.
- **Admin nav:** `src/lib/adminNav.ts` maps tabs → required capabilities; sidebar filters tabs by `hasCapability`.

### 6.2 Adding Future Permissions

Add new literals to the `AdminCapability` union:

```ts
export type AdminCapability =
  | "canManageUsers"
  | "canSuspendUsers"
  | "canResetPasswords"
  | "canManageAdminRoles"
  | "canManageStaffRoles"
  | "canManageDepartments"
  | "canManageSettings"
  | "canViewAuditLog"
  | "canManageProjects"      // NEW
  | "canAssignResources"     // NEW
  | "canScheduleRelease"     // NEW
  | "canViewBench";          // NEW
```

Then add corresponding columns to the `AdminRole` model and register nav tabs in `ADMIN_TABS`. No architectural change needed.

---

## 7. Audit Architecture

| Property | Detail |
|---|---|
| Entity | `AuditLog` (`audit_logs` table) |
| Service | `logAudit(params)` in `src/lib/auditLog.ts` |
| Categories | `ADMIN`, `USER` (enum `AuditCategory`) |
| Actor tracking | `actorId` FK → `User` |
| Target tracking | `targetUserId` FK → `User` |
| Old/new values | Not currently captured — only a free-text `details` field |
| Failure handling | Never throws — logs to `console.error` and continues |

### 7.1 Future Event Integration

```ts
// RESOURCE_ASSIGNED
logAudit({
  category: "ADMIN",
  actorId: teamLeadId,
  action: "RESOURCE_ASSIGNED",
  targetUserId: assignedUserId,
  details: `Assigned to project "${projectName}" at ${allocation}% from ${startDate}.`,
});

// RESOURCE_RELEASE_SCHEDULED
logAudit({
  category: "ADMIN",
  actorId: teamLeadId,
  action: "RESOURCE_RELEASE_SCHEDULED",
  targetUserId: assignedUserId,
  details: `Release scheduled for ${releaseDate}. Reason: ${reason}.`,
});

// RESOURCE_RELEASED
logAudit({
  category: "USER",  // automatic system action
  actorId: null,
  action: "RESOURCE_RELEASED",
  targetUserId: assignedUserId,
  details: `Allocation ended on ${releaseDate} (scheduled release).`,
});
```

The existing `logAudit` signature is sufficient. No extension required.

---

## 8. Notification Architecture

| Property | Detail |
|---|---|
| Entity | `Notification` (`notifications` table) — in-app bell |
| Email service | `notify(eventKey, params)` in `src/lib/email.ts` |
| Templates | `src/lib/emailTemplate.ts` — HTML wrapper |
| Event registry | `NOTIFICATION_EVENTS` in `src/lib/notificationEvents.ts` |
| Per-event toggle | `NotificationSetting` table, default-on when row absent |
| Per-role toggle | `Role.notificationsEnabled` |
| Failure handling | Never throws — fire-and-forget; SMTP no-ops to console when unconfigured |

### 8.1 Future Notification Integration

Add new entries to `NOTIFICATION_EVENTS`:

```ts
{ key: "RESOURCE_ASSIGNED", label: "Resource assigned to project", description: "..." },
{ key: "RESOURCE_RELEASE_SCHEDULED", label: "Release date set", description: "..." },
{ key: "RESOURCE_RELEASED", label: "Resource released from project", description: "..." },
{ key: "REMINDER_UPCOMING_RELEASE", label: "Upcoming release reminder", description: "..." },
```

The `notify()` function requires no signature changes. Gating (event toggle + role toggle + SMTP) is already handled.

---

## 9. Scheduler / Background Jobs

| Property | Detail |
|---|---|
| Framework | Vercel Cron (`vercel.json` `crons` array) |
| Existing job | `/api/cron/reminders` — daily at 09:00 SGT (`0 9 * * *`) |
| Job registration | `vercel.json` → `{ path, schedule }` |
| Manual trigger | `POST /api/cron/reminders` with `x-cron-secret` header |
| Failure handling | `sendReminders()` is idempotent and never throws; returns summary |

### 9.1 Pattern for Future Release Processing

Follow the exact same pattern as reminders:

1. Create `src/app/api/cron/process-releases/route.ts`.
2. Register in `vercel.json` (e.g. daily at 06:00).
3. Implement `processReleases()` in `src/lib/releases.ts` that expires allocations where `releaseDate <= today` and status is still active.
4. Never throw — log and return a summary.

**Important design note (see Section 16):** the allocation must stop contributing to capacity **even if the cron fails**. This is achieved by filtering on `releaseDate` at query time, not by relying on the cron to mutate state.

---

## 10. Database Conventions

| Property | Convention |
|---|---|
| Database | MariaDB / MySQL |
| ORM | Prisma 7 (`@prisma/adapter-mariadb`) |
| Migration framework | Prisma Migrate (`prisma/migrations/`) |
| Migration naming | `YYYYMMDDHHMMSS_descriptive_name` |
| ID strategy | Auto-increment `Int` |
| Timestamps | `createdAt` @default(now()), `updatedAt` @updatedAt on every model |
| Soft deletes | `isActive` boolean (no deletedAt) |
| Audit columns | None on domain tables — handled by `AuditLog` table |
| Indexing | FK fields always indexed (`@@index([fkId])`) |
| FK conventions | Named relations (`@relation("Name")`) with explicit `fields`/`references` |
| Cascade | Child entities use `onDelete: Cascade` (e.g. `ScoreItem`, `ApprovalStep`) |
| Set null | `onDelete: SetNull` where history must be preserved (`ScoreItem.kpiId`) |
| Snapshots | Text/weight fields copied at scoring time to preserve history |

### 10.1 Recommended Style for Future Tables

```prisma
model Project {
  id          Int      @id @default(autoincrement())
  name        String   @unique
  description String?  @db.Text
  isActive     Boolean  @default(true)
  teamLeadId  Int?
  teamLead    User?    @relation("ProjectTeamLead", fields: [teamLeadId], references: [id])
  assignments ProjectResourceAssignment[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([teamLeadId])
  @@index([isActive])
}

model ProjectResourceAssignment {
  id             Int      @id @default(autoincrement())
  projectId      Int
  project        Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  userId         Int
  user           User     @relation(fields: [userId], references: [id])
  allocationPercent Int   @default(0)   // 0..100+ per assignment
  startDate      DateTime @default(now())
  plannedReleaseDate DateTime?
  status         AssignmentStatus @default(ACTIVE)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([projectId])
  @@index([userId])
  @@index([status])
  @@index([plannedReleaseDate])
}

enum AssignmentStatus {
  ACTIVE
  RELEASE_SCHEDULED
  RELEASED
}
```

---

## 11. API Conventions

| Property | Convention |
|---|---|
| Route style | App Router: `src/app/<segment>/page.tsx` |
| Server actions | `"use server"` in `actions.ts` next to the page |
| Data access | Prisma via singleton `prisma` from `src/lib/prisma.ts` |
| Validation | Inline in action functions — `Number()`, `Number.isFinite()`, range checks |
| Response format | Server actions → `redirect()` with query params for success/error messages |
| Pagination | Not currently used (small org dataset) |
| Filters | Server-side in the RSC or action |
| Errors | Custom error classes (e.g. `ScoreSubmissionError`) or `fail()` → `redirect(?error=...)` |
| Auth gate | `requireUser()` / `requireCapability(cap)` at top of page/action |

### 11.1 Resource Management API Recommendation

- Create `src/app/resources/actions.ts` with server actions: `createProject`, `assignResource`, `scheduleRelease`, `releaseResource`.
- Create `src/app/resources/page.tsx` for the Projects list and resource table.
- Create `src/app/resources/[projectId]/page.tsx` for a single project's team view.
- Follow the same `requireCapability("canManageProjects")` gate pattern.
- Use `revalidatePath("/resources")` after mutations.

---

## 12. Frontend Architecture

### 12.1 Framework & Routing

- **Framework:** Next.js 16 App Router, React Server Components by default.
- **Routes:** `src/app/<segment>/page.tsx`.
- **Layout:** `src/app/layout.tsx` wraps everything in `<Nav>` → `<SidebarShell>`.
- **Navigation:** `SidebarShell` (client component) with collapsible sidebar, groups of links, badge counts.

### 12.2 Reusable Components

| Component | Location | Suitable For |
|---|---|---|
| `Card` | `src/components/ui/Card.tsx` | Project cards, resource summary panels |
| `StatCard` | `src/components/ui/StatCard.tsx` | Bench count, allocation totals, upcoming releases |
| `Avatar` | `src/components/ui/Avatar.tsx` | Team member thumbnails in resource tables |
| `Badge` | `src/components/ui/Badge.tsx` | Allocation status, over-allocation warning |
| `Toggle` | `src/components/ui/Toggle.tsx` | Settings switches |
| `SearchableSelect` | `src/components/ui/SearchableSelect.tsx` | User picker when assigning resources |
| `Button` | `src/components/ui/Button.tsx` | Form actions |
| `WarningBadge` | `src/components/WarningBadge.tsx` | Performance status on resource profile |
| `RankedBarList` | `src/components/RankedBarList.tsx` | Bench ranking, allocation distribution |
| `GaugeChart` | `src/components/GaugeChart.tsx` | Allocation gauge (0–100%+) |
| `TrendChart` | `src/components/TrendChart.tsx` | Performance trend on resource profile |
| `NotificationBell` | `src/components/NotificationBell.tsx` | (already in sidebar header) |
| `MonthPicker` | `src/components/MonthPicker.tsx` | Date picker for release scheduling |

### 12.3 State Management

- Server state: RSC data fetching + `revalidatePath` after mutations.
- Client state: `useState` + `useMemo` for local filtering (see `DashboardClient`).
- No global state library (no Redux/Zustand).

---

## 13. Existing Project / Resource Concepts

**Search results — no existing concept found** for:

- Project / Client / Assignment / Allocation / Resource / Bench / Team / Team Lead / Availability / Release date.

The codebase is purely KPI-scoring focused. All Resource Management domain concepts are **net-new**. No duplication risk.

**Partial concept — "Team":** The analytics page computes dynamic teams from the reporting hierarchy (descendants of top-of-hierarchy direct reports). This is not a stored entity and should not be confused with a project team.

---

## 14. Proposed Resource Domain Model

### 14.1 Entities

```
┌─────────────────────────────────────────────────────┐
│  Project                                            │
│  ─────────────────────────────────────────────────  │
│  id, name, description, isActive, teamLeadId        │
│  teamLeadId → User (the Team Lead)                  │
│  1 ─── * ProjectResourceAssignment                  │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│  ProjectResourceAssignment                          │
│  ─────────────────────────────────────────────────  │
│  id, projectId, userId, allocationPercent           │
│  startDate, plannedReleaseDate, status              │
│  projectId → Project                                │
│  userId → User (the Resource)                       │
└─────────────────────────────────────────────────────┘
```

### 14.2 Relationships

```
User (existing)
  │
  ├── 1 * ProjectResourceAssignment (as a resource)
  │        │
  │        └── * 1 Project
  │
  └── 1 * Project (as Team Lead, via teamLeadId)
```

```
Project
  │
  ├── 1 1 User (teamLeadId → Team Lead)
  │
  └── 1 * ProjectResourceAssignment
           │
           └── * 1 User (userId → assigned resource)
```

### 14.3 Why No Separate `ProjectTeam` Table

A `ProjectTeam` junction is unnecessary at R1. The team is the set of assignments linked to a project. Team membership = rows in `ProjectResourceAssignment` where `projectId = X` and `status = ACTIVE`. This is queryable without an extra table and avoids join complexity.

### 14.4 Assignment Lifecycle

```
ASSIGNED (ACTIVE)
  │
  ├── schedule release ──→ RELEASE_SCHEDULED
  │                            │
  │                            └── date passes ──→ RELEASED (automatic)
  │
  └── immediate release ──→ RELEASED (manual)
```

---

## 15. Allocation Calculation Recommendation

### 15.1 Domain Rules

| Sum of active `allocationPercent` for a user | Meaning |
|---|---|
| `0%` | Bench |
| `1–99%` | Partially Available |
| `100%` | Fully Allocated |
| `>100%` | Overallocated |

### 15.2 Recommended Approach: Computed at Query Time

**Do not store a cached `totalAllocation` column.** Instead, compute via Prisma aggregation:

```ts
async function getAllocationSummary(userId: number) {
  const activeAssignments = await prisma.projectResourceAssignment.findMany({
    where: { userId, status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] } },
    select: { allocationPercent: true },
  });
  const total = activeAssignments.reduce((sum, a) => sum + a.allocationPercent, 0);
  // derive bench / partial / full / overallocated from total
}
```

**Why this approach:**
- **Single source of truth** — no risk of a cached column drifting from actual assignments.
- **Scheduler-failure proof** — even if the cron doesn't run, an expired assignment is excluded by the `status` filter (or by adding `AND (plannedReleaseDate IS NULL OR plannedReleaseDate >= TODAY)`).
- **Simple to test** — pure function over an array, mirroring `computeWeightedAverage` in style.
- **Performance acceptable** — org size is small (< 100 users in typical deployment); the aggregation query is trivial for MariaDB.

### 15.3 Where the Logic Lives

Place a pure function `deriveAllocationStatus(totalPercent)` in a new `src/lib/allocation.ts` (mirroring `src/lib/scoreMath.ts`). This keeps it unit-testable without Prisma. The Prisma query lives in a service function in the same file.

---

## 16. Scheduled Release Workflow Recommendation

### 16.1 User Flow

1. Team Lead opens a resource's assignment.
2. Enters `plannedReleaseDate`, optional `reason` and `comments`.
3. Assignment status changes to `RELEASE_SCHEDULED`.
4. On or after `plannedReleaseDate`, the allocation stops counting toward capacity.

### 16.2 Critical Design Rule

**The capacity calculation MUST filter on date, not rely on status mutation.**

```ts
// Correct: filter at read time
const activeAssignments = await prisma.projectResourceAssignment.findMany({
  where: {
    userId,
    status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] },
    OR: [
      { plannedReleaseDate: null },
      { plannedReleaseDate: { gte: startOfDay(new Date()) } },
    ],
  },
});
```

**Why:** If the background scheduler crashes, is delayed, or Vercel Cron misses a run, allocations past their release date still correctly stop contributing. The `RELEASED` status written by the cron is a secondary cleanup (for audit/display), not the mechanism that enforces capacity.

### 16.3 Scheduler's Role

The cron (`/api/cron/process-releases`) should:
1. Find assignments where `status = RELEASE_SCHEDULED` AND `plannedReleaseDate <= today`.
2. Set `status = RELEASED`.
3. Log audit events (`RESOURCE_RELEASED`).
4. Notify the user and team lead (`RESOURCE_RELEASED` notification).

This is idempotent — re-running only affects rows not yet flipped to `RELEASED`.

---

## 17. Bench Calculation Recommendation

**Bench = a user whose effective allocation is 0%.**

Do not add an `isBench` boolean column. Instead:

```ts
const benchUserIds = (await prisma.user.findMany({
  where: { isActive: true },
  select: { id: true },
})).map(u => u.id);

const allocatedUserIds = new Set(
  (await prisma.projectResourceAssignment.findMany({
    where: { status: { in: ["ACTIVE", "RELEASE_SCHEDULED"] },
             plannedReleaseDate: { OR: [{ equals: null }, { gte: today }] } },
    select: { userId: true },
    distinct: ["userId"],
  })).map(a => a.userId),
);

const benchUsers = benchUserIds.filter(id => !allocatedUserIds.has(id));
```

A user with one assignment at `allocationPercent=0` is technically bench (0% allocation) but is "on a project" — the UI should distinguish between "bench (no projects)" and "assigned but 0% allocation". The `benchUsers` list here is the former.

---

## 18. Migration Risk Assessment

| Risk | Rating | Rationale |
|---|---|---|
| Adding new tables (`projects`, `project_resource_assignments`) | **LOW** | Additive only — no schema changes to existing tables |
| Adding `AssignmentStatus` enum | **LOW** | New enum, no existing data affected |
| Adding `AdminCapability` variants | **MEDIUM** | Requires DB column additions to `admin_roles`; all existing rows need defaults |
| Nav sidebar changes | **LOW** | Filtered by capability — new tabs invisible to users without the capability |
| Cron job deployment | **MEDIUM** | `vercel.json` edit + new env var (`CRON_SECRET` already exists) |
| Performance on allocation queries | **LOW** | Small dataset; single indexed query per user |
| Over-allocation validation race | **MEDIUM** | Two concurrent assignments could push >100% — needs application-level check (no DB constraint possible across rows) |
| KPI regression | **LOW** | No KPI tables touched |
| Dashboard/Analytics regression | **LOW** | RM reads KPI data but does not modify it |

**Overall: MEDIUM** — dominated by the AdminRole column additions and the lack of cross-row DB constraints for over-allocation checks.

---

## 19. Regression Risks

The following XOne functionality must be regression-tested after RM implementation:

1. **Login** — session/auth flow unaffected but must be verified (RM code lives behind new capability gates).
2. **User management** — adding columns to `AdminRole` must not break the existing user CRUD.
3. **Departments** — no change, but verify admin panel still loads.
4. **Staff roles & KPIs** — no change, but verify KPI CRUD still works.
5. **Reporting hierarchy** — no schema change to `User.reportsTo`, but verify the tree still renders.
6. **KPI configuration** — no change.
7. **KPI scoring** — verify score submission, approval chain, and rejection flows are unaffected.
8. **Score approval** — verify multi-step approval still processes correctly.
9. **Performance dashboard** — verify dashboard loads and filters work.
10. **Personal scorecard** — verify `/me` still renders trend and improvement areas.
11. **Notifications** — verify in-app + email channels still fire for existing events.
12. **Requests** — verify concern raise/resolve flow is unaffected.
13. **Admin permissions** — verify existing capabilities still gate correctly after column additions.
14. **Audit** — verify existing audit writes still succeed.
15. **Reports** — verify CSV export and history view still work.

---

## 20. Testing Baseline

### 20.1 Baseline Results (run 2026-09-19)

| Check | Command | Result |
|---|---|---|
| Type-check | `npx tsc --noEmit` | **PASS** — no errors |
| Unit tests | `npx vitest run` | **PASS** — 27 tests across 3 files |
| Lint | `npx eslint` | **1 pre-existing error** (unrelated — `react-hooks/set-state-in-effect` in `SearchableSelect.tsx:50`) |
| Build | `npm run build` | Not run (analysis only) |

### 20.2 Existing Test Files

| File | Tests | Coverage |
|---|---|---|
| `src/lib/scoreMath.test.ts` | 8 | Weighted average calculation |
| `src/lib/isoWeek.test.ts` | 12 | ISO week formatting and month attribution |
| `src/lib/warningTypes.test.ts` | 7 | Warning status derivation |

### 20.3 Test Framework

- **Unit:** Vitest (`vitest.config.mts`)
- **Integration:** None currently
- **Frontend component tests:** None currently
- **E2E:** None currently

### 20.4 Recommendation for RM

Before R1 implementation, add tests for:
- `deriveAllocationStatus()` — bench / partial / full / overallocated boundaries
- `deriveEffectiveAllocation()` — date filtering logic (today before, on, after release date)
- `deriveBenchStatus()` — 0% vs no-assignment distinction

These mirror the existing pattern of pure-function unit tests (`scoreMath.test.ts`, `warningTypes.test.ts`).

---

## 21. Recommended R1 Implementation Sequence

| Step | Description | Dependencies |
|---|---|---|
| 1 | Add `Project`, `ProjectResourceAssignment`, `AssignmentStatus` to schema + migration | — |
| 2 | Add `AdminCapability` variants (`canManageProjects`, `canAssignResources`, `canScheduleRelease`, `canViewBench`) + columns to `AdminRole` | — |
| 3 | Create `src/lib/allocation.ts` with `deriveAllocationStatus` + unit tests | — |
| 4 | Create `src/lib/releases.ts` with `processReleases` + unit tests | step 3 |
| 5 | Create `/admin/resources` page + server actions (list, create project, assign resource) | steps 1–3 |
| 6 | Add nav tab in `ADMIN_TABS` | step 2 |
| 7 | Add notification events (`RESOURCE_ASSIGNED`, `RESOURCE_RELEASE_SCHEDULED`, `RESOURCE_RELEASED`) | — |
| 8 | Create `/resources` bench view | step 5 |
| 9 | Create `/api/cron/process-releases` + register in `vercel.json` | step 4 |
| 10 | Create Resource profile panel (embeds existing KPI trend/status reads) | — |
| 11 | Regression test the 15 items in Section 19 | — |

**Suggested phases:**
- **R1A:** Steps 1–6 (schema, permissions, project CRUD, assignment UI).
- **R1B:** Steps 7–9 (notifications, bench, cron release processing).
- **R1C:** Step 10 (resource profile — KPI integration).

---

## 22. Open Questions

1. **Can one user hold multiple concurrent assignments?** Assumed yes (a developer split across two projects). The schema supports this. Confirm with product owner.
2. **Should `allocationPercent` allow >100 on a single assignment?** Recommend capping at 100 per assignment; overallocation comes from summing multiple assignments.
3. **Does "Team Lead" need to be a distinct role from the existing `User.reportsTo` manager?** Recommend using `Project.teamLeadId` — a project team lead may differ from the org-chart manager.
4. **Should RM be in the main sidebar or under Admin?** Recommend a main sidebar tab gated by `canViewBench` (so all users can see bench/upcoming releases), with project management under Admin gated by `canManageProjects`.
5. **Is there a "client" entity needed?** Not in R1 scope. `Project.description` can hold client name if needed. Can be added later.
6. **Does bench need its own page or is it a filter on the Projects list?** Recommend a dedicated bench view (everyone at 0% allocation) for visibility, with a link to assign.

---

## 23. Blockers

**None.** The codebase is ready for R1 analysis and planning.

---

## Final Summary

### Existing Architecture

XOne is a Next.js 16 RSC application with MariaDB (Prisma 7). Employees (`User`) are organised in a self-referential `reportsTo` tree. Weekly KPI scores flow up a manager approval chain, with configurable warning thresholds and dual-channel notifications (in-app + email). Permissions are capability-based (`AdminRole` booleans + Super Admin bypass). Audit is append-only via a generic `logAudit` service.

### Reusable Components

- `Card`, `StatCard`, `Avatar`, `Badge`, `Button`, `Toggle`, `SearchableSelect`, `WarningBadge`
- Charts: `GaugeChart`, `TrendChart`, `RankedBarList`, `AnalyticsCharts`
- Sidebar navigation pattern: `SidebarShell` with grouped `ADMIN_TABS`
- Pure logic: `computeWeightedAverage`, `computeWarningStatus`, `getPersonalPerformance`, `getTeamDashboardData`, `deriveWarningStatus`
- Services: `logAudit`, `notify`, `sendReminders`
- Cron route pattern: `/api/cron/reminders`

### Major Risks

1. **AdminRole column migration** — adding 4 capability booleans requires defaults for existing rows (MEDIUM).
2. **Over-allocation race** — no DB-level cross-row constraint; must be enforced in application logic (MEDIUM).
3. **Cron dependency** — scheduled releases rely on a background job; mitigated by date-filter-at-read-time design (LOW with mitigation).
4. **Pre-existing lint error** — `SearchableSelect.tsx` has a `set-state-in-effect` violation; unrelated to RM but should be addressed.
5. **Test coverage** — only 27 unit tests exist; RM should follow the pure-function test pattern to avoid reducing coverage.

### Recommended Data Model

Three new tables: `Project`, `ProjectResourceAssignment`, plus a new `AssignmentStatus` enum. `ProjectResourceAssignment` references `User` (the resource) and `Project`. Team Lead is `Project.teamLeadId → User`. No changes to existing KPI, audit, or notification tables — they are extended by adding rows, not columns.

### Recommended Allocation Logic

Pure function `deriveAllocationStatus(totalPercent)` in `src/lib/allocation.ts`. Total computed at query time by summing `allocationPercent` across active assignments (filtered by status AND `plannedReleaseDate`). Boundaries: 0% = Bench, 1–99% = Partial, 100% = Full, >100% = Overallocated. Unit-tested like `scoreMath.test.ts`.

### Recommended Release Logic

Team Lead sets `plannedReleaseDate` → status `RELEASE_SCHEDULED`. Capacity calculation filters `plannedReleaseDate >= today` at read time, so expired allocations stop counting even if the cron hasn't run. The cron (`/api/cron/process-releases`, daily) flips status to `RELEASED`, writes audit logs, and fires notifications. Idempotent and scheduler-failure-proof.

### KPI Integration

Read-only composition on the Resource profile screen:
- Latest/previous score → `prisma.weeklyScore.findFirst({ orderBy: isoWeek desc })`
- Trend → `getPersonalPerformance(userId)` from `src/lib/dashboard.ts`
- Status → `computeWarningStatus(userId, role.warningPolicyApplies)` from `src/lib/warnings.ts`

No KPI logic is duplicated. No KPI tables are modified.

### Test / Build Baseline

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npx vitest run` | 27/27 PASS |
| `npx eslint` | 1 pre-existing error (SearchableSelect, unrelated) |

### R1 Readiness

**READY FOR R1**
