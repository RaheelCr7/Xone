-- AlterTable
ALTER TABLE `Kpi` ADD COLUMN `type` ENUM('MANUAL', 'HYBRID', 'SYSTEM') NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE `WeeklyScore` ADD COLUMN `employeeComment` TEXT NULL,
    ADD COLUMN `improvementAreas` TEXT NULL,
    ADD COLUMN `nextPeriodFocus` TEXT NULL,
    ADD COLUMN `reviewPeriodId` INTEGER NULL,
    ADD COLUMN `templateVersion` INTEGER NULL,
    ADD COLUMN `whatWentWell` TEXT NULL;

-- CreateTable
CREATE TABLE `ReviewPeriod` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `type` ENUM('WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL') NOT NULL DEFAULT 'WEEKLY',
    `label` VARCHAR(191) NOT NULL,
    `startDate` DATETIME(3) NOT NULL,
    `endDate` DATETIME(3) NOT NULL,
    `status` ENUM('UPCOMING', 'OPEN', 'SCORING', 'APPROVAL', 'CLOSED') NOT NULL DEFAULT 'UPCOMING',
    `scoringDeadline` DATETIME(3) NULL,
    `approvalDeadline` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ReviewPeriod_status_idx`(`status`),
    INDEX `ReviewPeriod_startDate_idx`(`startDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `KpiTemplate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `roleId` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('DRAFT', 'ACTIVE', 'RETIRED') NOT NULL DEFAULT 'DRAFT',
    `effectiveFrom` DATETIME(3) NULL,
    `effectiveUntil` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `KpiTemplate_roleId_idx`(`roleId`),
    INDEX `KpiTemplate_status_idx`(`status`),
    UNIQUE INDEX `KpiTemplate_roleId_version_key`(`roleId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `KpiTemplateItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `templateId` INTEGER NOT NULL,
    `text` VARCHAR(191) NOT NULL,
    `weight` DOUBLE NOT NULL DEFAULT 0,
    `type` ENUM('MANUAL', 'HYBRID', 'SYSTEM') NOT NULL DEFAULT 'MANUAL',
    `order` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `KpiTemplateItem_templateId_idx`(`templateId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PerformanceEvidence` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `scoreItemId` INTEGER NOT NULL,
    `sourceModule` VARCHAR(191) NOT NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` INTEGER NULL,
    `label` VARCHAR(191) NOT NULL,
    `content` TEXT NULL,
    `createdBy` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PerformanceEvidence_scoreItemId_idx`(`scoreItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `WeeklyScore_reviewPeriodId_idx` ON `WeeklyScore`(`reviewPeriodId`);

-- AddForeignKey
ALTER TABLE `KpiTemplate` ADD CONSTRAINT `KpiTemplate_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `KpiTemplateItem` ADD CONSTRAINT `KpiTemplateItem_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `KpiTemplate`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PerformanceEvidence` ADD CONSTRAINT `PerformanceEvidence_scoreItemId_fkey` FOREIGN KEY (`scoreItemId`) REFERENCES `ScoreItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_reviewPeriodId_fkey` FOREIGN KEY (`reviewPeriodId`) REFERENCES `ReviewPeriod`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
