# XOne Entity Ownership Matrix

| Entity | Owner | Consumers | Shared? |
|--------|-------|-----------|---------|
| User | Core | All | Yes |
| Department | Core | All | Yes |
| Role (StaffRole) | Core | Performance, HR (future), RM | Yes |
| AdminRole | Core | All (permissions) | Yes |
| Kpi | Performance | Performance, AI | No |
| KpiTemplate | Performance | Performance, Insights | No |
| KpiTemplateItem | Performance | Performance | No |
| ReviewPeriod | Performance | Performance, reminders | No |
| PerformanceEvidence | Performance | Performance | No |
| WeeklyScore | Performance | Performance, AI | No |
| ScoreItem | Performance | Performance | No |
| ApprovalStep | Performance | Performance | No |
| ScoringPolicy | Performance | Performance | No |
| Project | Project Foundation | RM, AI, Finance, Engineering | Yes |
| ProjectTeam | Resource Management | RM, AI | No |
| ProjectResourceAssignment | Resource Management | RM, AI, Insights | No |
| ResourceRequest | Resource Management | RM, AI | No |
| ResourceRequestCandidate | Resource Management | RM, AI | No |
| ResourceRequestSkill | Resource Management | RM | No |
| ResourceNote | Resource Management | RM, AI | No |
| Skill | Shared (RM) | RM, HR, Engineering, AI | Yes |
| UserSkill | Shared (RM) | RM, HR, Engineering, AI | Yes |
| AIInteraction | AI | AI | No |
| Notification | Core | All | Yes |
| AuditLog | Core | All | Yes |

## Ownership Rules

1. **Owning module** defines the schema, business logic, and CRUD operations
2. **Consumers** should use public contracts for cross-domain facts. Current Insight compositions and some AI tool handlers still contain direct Prisma joins or lookups; these are documented implementation exceptions, not a completed isolation guarantee.
3. **Shared** entities are owned by Core or a designated module but accessible to all
4. **No module** may directly query another module's internal tables

## Future Entity Projections

| Future Entity | Future Module | References |
|--------------|---------------|------------|
| EmployeeProfile | HR | User.id |
| EmploymentDetails | HR | User.id |
| Leave | HR | User.id |
| Compensation | HR | User.id |
| Milestone | Projects | Project.id |
| RAID | Projects | Project.id |
| Deliverable | Projects | Project.id |
| ChangeRequest | Projects | Project.id |
| Document | Documents | User.id, Project.id |
| Timesheet | Timesheets | User.id, Project.id |
