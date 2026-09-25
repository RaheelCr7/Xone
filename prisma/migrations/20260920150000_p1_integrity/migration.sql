-- P1 integrity snapshots and idempotency guards.
ALTER TABLE `WeeklyScore`
  ADD COLUMN `templateId` INTEGER NULL,
  ADD COLUMN `staffRoleIdAtTime` INTEGER NULL,
  ADD COLUMN `staffRoleNameAtTime` VARCHAR(191) NULL,
  ADD COLUMN `departmentIdAtTime` INTEGER NULL,
  ADD COLUMN `departmentNameAtTime` VARCHAR(191) NULL,
  ADD COLUMN `managerIdAtTime` INTEGER NULL,
  ADD COLUMN `revisionHistory` LONGTEXT NULL,
  ADD INDEX `WeeklyScore_templateId_idx` (`templateId`),
  ADD CONSTRAINT `WeeklyScore_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `KpiTemplate`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ScoreItem`
  ADD COLUMN `kpiType` ENUM('MANUAL', 'HYBRID', 'SYSTEM') NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN `templateItemId` INTEGER NULL,
  ADD INDEX `ScoreItem_templateItemId_idx` (`templateItemId`),
  ADD CONSTRAINT `ScoreItem_templateItemId_fkey` FOREIGN KEY (`templateItemId`) REFERENCES `KpiTemplateItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ProjectResourceAssignment`
  ADD UNIQUE INDEX `ProjectResourceAssignment_resourceRequestId_userId_key` (`resourceRequestId`, `userId`);

ALTER TABLE `ResourceRequestCandidate`
  ADD UNIQUE INDEX `ResourceRequestCandidate_resourceRequestId_userId_key` (`resourceRequestId`, `userId`);
