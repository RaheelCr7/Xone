-- F2 Dynamic scoring ownership: additive and backward compatible.
-- Adds an immutable scoring-ownership snapshot and a Management-override summary to WeeklyScore.
-- No existing column is altered or dropped; no historical review content is rewritten.

-- AlterTable
ALTER TABLE `WeeklyScore` ADD COLUMN `lastOverriddenAt` DATETIME(3) NULL,
    ADD COLUMN `lastOverriddenById` INTEGER NULL,
    ADD COLUMN `lastOverrideReason` TEXT NULL,
    ADD COLUMN `scoringDevelopmentManagerId` INTEGER NULL,
    ADD COLUMN `scoringOwnerId` INTEGER NULL,
    ADD COLUMN `scoringOwnerType` ENUM('TEAM_LEAD', 'HOD', 'MANAGER_FALLBACK', 'LEGACY') NULL,
    ADD COLUMN `scoringOwnershipDate` DATETIME(3) NULL,
    ADD COLUMN `scoringProjectCount` INTEGER NULL,
    ADD COLUMN `scoringProjectId` INTEGER NULL,
    ADD COLUMN `scoringProjectName` VARCHAR(191) NULL,
    ADD COLUMN `scoringResourceState` ENUM('SINGLE', 'SHARED', 'BENCH') NULL,
    ADD COLUMN `scoringTeamLeadId` INTEGER NULL;

-- CreateIndex
CREATE INDEX `WeeklyScore_scoringOwnerId_status_idx` ON `WeeklyScore`(`scoringOwnerId`, `status`);

-- CreateIndex
CREATE INDEX `WeeklyScore_lastOverriddenById_idx` ON `WeeklyScore`(`lastOverriddenById`);

-- AddForeignKey
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_scoringOwnerId_fkey` FOREIGN KEY (`scoringOwnerId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_lastOverriddenById_fkey` FOREIGN KEY (`lastOverriddenById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill (idempotent): every pre-F2 review keeps the scorer it already had, classified LEGACY.
-- No project ownership is fabricated for historical reviews.
UPDATE `WeeklyScore`
SET `scoringOwnerType` = 'LEGACY', `scoringOwnerId` = `scorerId`
WHERE `scoringOwnerType` IS NULL;
