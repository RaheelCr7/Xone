-- Preserve the ISO-week column for legacy rows, but make ReviewPeriod.id the
-- uniqueness key for all new generalized reviews. Existing nullable period
-- references remain nullable for pre-maturation weekly history.
UPDATE `WeeklyScore` ws
JOIN (
  SELECT `label`, MIN(`id`) AS periodId
  FROM `ReviewPeriod`
  WHERE `type` = 'WEEKLY'
  GROUP BY `label`
  HAVING COUNT(*) = 1
) rp ON rp.`label` = ws.`isoWeek`
SET ws.`reviewPeriodId` = rp.periodId
WHERE ws.`reviewPeriodId` IS NULL;

-- MySQL cannot drop and recreate a foreign key with the same name in one
-- ALTER TABLE statement (error 1826), so release the name first.
ALTER TABLE `WeeklyScore`
  DROP FOREIGN KEY `WeeklyScore_reviewPeriodId_fkey`;

ALTER TABLE `WeeklyScore` DROP INDEX `WeeklyScore_targetUserId_isoWeek_key`;
ALTER TABLE `WeeklyScore` ADD UNIQUE INDEX `WeeklyScore_targetUserId_reviewPeriodId_key`(`targetUserId`, `reviewPeriodId`);
ALTER TABLE `WeeklyScore` ADD INDEX `WeeklyScore_targetUserId_isoWeek_idx`(`targetUserId`, `isoWeek`);
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_reviewPeriodId_fkey` FOREIGN KEY (`reviewPeriodId`) REFERENCES `ReviewPeriod`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
