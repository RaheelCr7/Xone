-- P1 integrity snapshots and idempotency guards.
ALTER TABLE `WeeklyScore` ADD COLUMN `templateId` INTEGER NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `staffRoleIdAtTime` INTEGER NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `staffRoleNameAtTime` VARCHAR(191) NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `departmentIdAtTime` INTEGER NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `departmentNameAtTime` VARCHAR(191) NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `managerIdAtTime` INTEGER NULL;
ALTER TABLE `WeeklyScore` ADD COLUMN `revisionHistory` LONGTEXT NULL;
ALTER TABLE `WeeklyScore` ADD INDEX `WeeklyScore_templateId_idx` (`templateId`);
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `KpiTemplate`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ScoreItem` ADD COLUMN `kpiType` ENUM('MANUAL', 'HYBRID', 'SYSTEM') NOT NULL DEFAULT 'MANUAL';
ALTER TABLE `ScoreItem` ADD COLUMN `templateItemId` INTEGER NULL;
ALTER TABLE `ScoreItem` ADD INDEX `ScoreItem_templateItemId_idx` (`templateItemId`);
ALTER TABLE `ScoreItem` ADD CONSTRAINT `ScoreItem_templateItemId_fkey` FOREIGN KEY (`templateItemId`) REFERENCES `KpiTemplateItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ProjectResourceAssignment` ADD UNIQUE INDEX `ProjectResourceAssignment_resourceRequestId_userId_key` (`resourceRequestId`, `userId`);

ALTER TABLE `ResourceRequestCandidate` ADD UNIQUE INDEX `ResourceRequestCandidate_resourceRequestId_userId_key` (`resourceRequestId`, `userId`);
