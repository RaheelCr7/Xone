CREATE INDEX `WeeklyScore_currentApproverId_status_idx` ON `WeeklyScore`(`currentApproverId`, `status`);
CREATE INDEX `WeeklyScore_targetUserId_status_submittedAt_idx` ON `WeeklyScore`(`targetUserId`, `status`, `submittedAt`);
