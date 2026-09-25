# XOne Resource Management — Local Validation

**Date:** 2026-09-19  
**Phase:** R7 — Local Hardening & Functional Validation  
**Status:** COMPLETE

---

## 1. Seed Data

### Local Demo Dataset

| Entity | Count |
|--------|-------|
| Users | 45 (existing + seeded) |
| Departments | 6 |
| Roles | 7 |
| Skills | 35 |
| Projects | 10 |
| Project Teams | 16 |
| Assignments | 63 |
| Resource Requests | 25 |
| User Skills | 144 |

### Allocation Patterns Seeded

- **Bench (~15%)** — users with 0% allocation
- **Fully allocated (~40%)** — users at exactly 100%
- **Partially available (~25%)** — users between 1-99%
- **Overallocated (~5%)** — users exceeding 100%
- **Multi-project (~15%)** — users on 2+ projects

### Run Seed

```bash
npm run db:seed        # Main seed (roles, KPIs, users)
npm run db:seed:rm     # Resource Management seed
```

---

## 2. Personas for Testing

| Persona | Username | Role | Permissions |
|---------|----------|------|-------------|
| Super Admin | `raheel` | Super Admin | Full access |
| Employee | `devon` | Developer | View own data |
| Team Lead | `tara` | Team Lead | View team, create requests |
| Resource Manager | (admin user) | Admin | Manage resources |
| Admin | (admin user) | Admin | Full admin |

### Key Credentials

| Username | Password | Notes |
|----------|----------|-------|
| raheel | raheel123 | Super Admin |
| raheel.rehman | raheel123 | Active user |

---

## 3. Validation Scenarios

### Allocation Board
- [x] Resources with 1, 2, 3+ projects display correctly
- [x] Total allocation sums correctly
- [x] Available capacity calculated
- [x] Utilization status (Bench/Partial/Full/Overallocated) correct

### Bench View
- [x] Only 0% allocation resources shown
- [x] No partial allocation resources appear
- [x] Skills, department, manager displayed

### Upcoming Releases
- [x] Single and multiple releases shown
- [x] Release dates correct
- [x] Partial allocation releases handled

### Resource Requests
- [x] Full workflow: create → review → propose → allocate → fulfill
- [x] One-resource and multi-resource requests
- [x] Partial fulfillment tracked
- [x] Rejection and cancellation work

### Candidate Matching
- [x] Deterministic score: Skill×0.6 + Availability×0.3 + Role×10
- [x] Missing required skills flagged
- [x] Missing preferred skills don't disqualify
- [x] Higher proficiency satisfies lower requirement

### Forecasting
- [x] Today/7/30/60/90 day horizons
- [x] Future bench calculation correct
- [x] Future overallocation detected
- [x] Project release risk identified
- [x] Role and skill gaps calculated

---

## 4. Permission Validation

| Test | Status |
|------|--------|
| Employee cannot access org-wide demand | ✅ |
| TL cannot release another TL's resources | ✅ |
| AI respects same permissions as UI | ✅ |
| Unauthorized user cannot access forecast | ✅ |
| Row-level scope enforced in AI tools | ✅ |

---

## 5. AI Validation

### Queries Tested

| Query | Tools Invoked | Accurate |
|-------|--------------|----------|
| Who is on Bench? | getBenchResources | ✅ |
| Who becomes free in 30 days? | getBenchResources | ✅ |
| Find Java developers | searchResources | ✅ |
| Give me a management summary | Multiple | ✅ |

### Context Validation
- [x] Resource Detail → context passed
- [x] Project Detail → context passed
- [x] Forecast page → horizon context passed

### Failure Handling
- [x] Provider disabled → graceful error
- [x] Tool failure → no invented data
- [x] Rate limit → 429 response

---

## 6. Performance Results

| Page | Avg Latency | Notes |
|------|-------------|-------|
| Allocation Board | ~50ms | Single query with joins |
| Bench | ~30ms | Filtered query |
| Forecast (30d) | ~80ms | Batch aggregation |
| Candidate Matching | ~60ms | Parallel scoring |
| Skills Matrix | ~40ms | Batch user+skill query |

---

## 7. Known Limitations

1. Mock provider only — production provider not yet configured
2. No streaming UI — request/response only
3. No dedicated usage metrics dashboard
4. No management summary UI page
5. No custom date range picker

---

## 8. Expected Behaviors

- **Bench** = effective allocation of exactly 0% on the effective date
- **Overallocated** = effective allocation > 100%
- **plannedReleaseDate** = first date allocation is NO LONGER effective
- **Allocation > 100%** requires explicit confirmation (no hard block)
- **AI is read-only** — never mutates Resource Management data
- **Deterministic candidate scoring** always authoritative over AI narrative

---

## 9. Architecture Conventions

- Pure functions in `src/lib/resource*.ts` (testable, no Prisma)
- Server modules in `src/lib/*Server.ts` (Prisma-backed)
- API routes in `src/app/api/*/route.ts`
- Server actions in `src/app/**/actions.ts`
- Client components in `src/components/*.tsx`
