-- Indexes for the queries the app actually runs (one statement per line, TiDB-safe):
--   audit log page/export filter by category and sort by createdAt
--   comments feed sorts posts by createdAt
--   AI daily limit counts a user's interactions since midnight
--   allocation and bench views filter a person's assignments by status
-- The single-column WeeklyScore(currentApproverId) index is covered by the existing (currentApproverId, status) index.
CREATE INDEX `AuditLog_category_createdAt_idx` ON `AuditLog`(`category`, `createdAt`);
CREATE INDEX `Post_createdAt_idx` ON `Post`(`createdAt`);
CREATE INDEX `AIInteraction_userId_createdAt_idx` ON `AIInteraction`(`userId`, `createdAt`);
CREATE INDEX `ProjectResourceAssignment_userId_status_idx` ON `ProjectResourceAssignment`(`userId`, `status`);
DROP INDEX `WeeklyScore_currentApproverId_idx` ON `WeeklyScore`;
