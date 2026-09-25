# XOne Operational Inventories

## Authoritative audit inventory

The following production mutations require an operational audit in the same transaction as the domain write: user create/update, activation/suspension, password reset, Admin Role and Super Admin changes, Staff Role and hierarchy changes; KPI template create/update/activate/retire, review create/score/change/submit/return/approve/reopen, employee acknowledgement, and warning-policy changes; project and Project Team create/update, assignment create/update, release schedule/cancel/complete, transfer, Resource Request create/update/cancel, candidate proposal/allocation, bulk assignment/release/transfer, skill mutation, and resource-note mutation.

Non-authoritative telemetry includes request timing, read activity, AI-interaction diagnostics, email delivery outcomes, and notification delivery diagnostics. These records must remain outside the authoritative transaction.

The current implementation uses `writeOperationalAudit(tx, ...)` in the mutation transaction. Representative success and audit-failure paths are exercised with a transaction harness; actual database rollback has not been executed against a disposable database.

| Authoritative mutation | Production command path | Transactional audit |
| --- | --- | --- |
| User create, profile/admin edit, hierarchy, activation, suspension, password, Admin Role, Super Admin | `src/app/admin/users/actions.ts` | Yes |
| Personal profile edit | `src/app/profile/actions.ts` | Yes |
| Staff Role and KPI mutation | `src/app/admin/roles/actions.ts` | Yes |
| Admin Role mutation | `src/app/admin/admin-roles/actions.ts` | Yes |
| Department mutation | `src/app/admin/departments/actions.ts` | Yes |
| Warning policy and notification settings | `src/app/admin/settings/actions.ts` | Yes |
| KPI template draft/activate/retire and review period create/transition | `src/lib/scoring.ts` | Yes; draft edits create a new version, not an in-place template update |
| Score submission/resubmission, approval, return, acknowledgement | `src/lib/scoring.ts`, `src/app/approvals/[scoreId]/actions.ts`, `src/app/me/actions.ts` | Yes; no separate reopen command exists |
| Project and Project Team create/update | `src/lib/resourceProjects.ts`, `src/lib/resourceTeams.ts` | Yes |
| Assignment create/update and release schedule/cancel/change/complete | `src/lib/resourceAssignments.ts`, `src/lib/resourceReleases.ts` | Yes |
| Request create/status/cancel and candidate proposal/allocation/rejection | `src/lib/resourceRequests.ts`, `src/lib/resourceCandidates.ts` | Yes |
| Bulk assignment/release/transfer | `src/lib/resourceBulk.ts`, `src/lib/resourceReleases.ts` | Yes; transfer and assignment batch operations commit per item |
| Skill and resource-note mutation | `src/lib/resourceSkills.ts`, `src/lib/resourceNotes.ts` | Yes |
| CSV employee/project/assignment/skill import | `src/lib/resourceImport.ts` | Yes per accepted row; assignment import reuses audited assignment command |

`resourceBulk` assign/transfer are service-only; project-page bulk release scheduling is a production action. Project and review deletion have no ordinary UI command. Concern and announcement workflows are outside the authoritative inventory above; their diagnostic audit calls remain best effort.

## Notification producer inventory

| Event | Current producer | Intended recipient |
| --- | --- | --- |
| SCORE_SUBMITTED | scoring and approval actions | next approver |
| SCORE_APPROVED | approval action | scored employee |
| SCORE_REJECTED | approval action | scorer |
| RESOURCE_REQUEST_CREATED | resource request service | resource managers |
| RESOURCE_CANDIDATE_PROPOSED | resource candidate service | proposed resource |
| RESOURCE_ASSIGNED | resource assignment flow | assigned resource |
| RESOURCE_RELEASE_SCHEDULED / RESOURCE_RELEASE_CHANGED | release service | assigned resource |
| RESOURCE_RELEASED | release completion flow | assigned resource |
| REMINDER_UNSCORED_TEAM | reminder sweep | responsible manager |
| REMINDER_STALE_APPROVAL | reminder sweep | pending approver |
| REMINDER_STALE_CONCERN | reminder sweep | responsible manager/top hierarchy |

`src/lib/email.ts` upserts the in-app notification before separately attempting email. Email eligibility and provider success do not determine the in-app row. The P3C tests exercise the event recipient, link, and subject for score submission/approval/return, request creation, candidate proposal, resource assignment, and scheduled/completed release. The four review frequencies, stored deadline behavior, stale approval identity, repeated-sweep key, and no-email/SMTP-failure/success cases are also tested. In-app notification writes are not in the authoritative domain transaction; a notification persistence failure is logged and does not roll back the business command.

## Retention and index review

Normal administration uses project status transitions rather than physical project deletion. Six historical foreign keys now use `RESTRICT` in `20260923150000_p3c_retention_guards`: role-to-template, score-to-template, team-to-project, assignment-to-project, request-to-project, and candidate-to-request. Role deletion additionally checks for users, templates, historical scores, and requests. Approved scores, released assignments, and fulfilled/cancelled requests have no ordinary delete command. These are schema and application changes pending live migration verification.

| Query pattern | Existing support | P3C decision |
| --- | --- | --- |
| Pending reviews by approver and status | Separate indexes on `currentApproverId` and `status` | Added `[currentApproverId, status]` for the combined predicate. |
| Recent approved scores per target ordered by submission | Unique `[targetUserId, isoWeek]` and separate `status` | Added `[targetUserId, status, submittedAt]` for the bounded dashboard query. |
| Warning streak by target and period | Unique `[targetUserId, isoWeek]` | No further index; the leading target key supports the user partition and period ordering. |
| Team/project assignments and release dates | Indexes on team, user, status, and release date | No speculative composite index before a live query plan. |
| Demand by status and required date | Separate status and required-date indexes | No speculative composite index before a live query plan. |
| Unread notifications | Existing `[userId, readAt]` | No additional index required. |

The index migration is `20260923170000_p3c_pending_review_index`. Neither new migration has been applied to an existing database in this workspace.
