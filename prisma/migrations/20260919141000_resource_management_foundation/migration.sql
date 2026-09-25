-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canAssignResources` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canCreateProjects` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canEditAssignment` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canEditProjects` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canManageProjectTeams` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canScheduleRelease` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewAllResources` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewBench` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewProjects` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewResources` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `Project` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectCode` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `clientName` VARCHAR(191) NULL,
    `description` TEXT NULL,
    `projectManagerUserId` INTEGER NULL,
    `deliveryManagerUserId` INTEGER NULL,
    `startDate` DATETIME(3) NULL,
    `expectedEndDate` DATETIME(3) NULL,
    `actualEndDate` DATETIME(3) NULL,
    `status` ENUM('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `createdBy` INTEGER NULL,
    `updatedBy` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Project_projectCode_key`(`projectCode`),
    INDEX `Project_projectManagerUserId_idx`(`projectManagerUserId`),
    INDEX `Project_deliveryManagerUserId_idx`(`deliveryManagerUserId`),
    INDEX `Project_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProjectTeam` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectId` INTEGER NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `teamLeadUserId` INTEGER NULL,
    `description` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProjectTeam_projectId_idx`(`projectId`),
    INDEX `ProjectTeam_teamLeadUserId_idx`(`teamLeadUserId`),
    UNIQUE INDEX `ProjectTeam_projectId_name_key`(`projectId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProjectResourceAssignment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectId` INTEGER NOT NULL,
    `projectTeamId` INTEGER NULL,
    `userId` INTEGER NOT NULL,
    `projectRole` VARCHAR(191) NULL,
    `allocationPercentage` INTEGER NOT NULL DEFAULT 0,
    `startDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `plannedReleaseDate` DATETIME(3) NULL,
    `actualReleaseDate` DATETIME(3) NULL,
    `status` ENUM('PLANNED', 'ACTIVE', 'RELEASE_SCHEDULED', 'RELEASED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `assignedByUserId` INTEGER NULL,
    `releaseScheduledByUserId` INTEGER NULL,
    `releasedByUserId` INTEGER NULL,
    `releaseReason` TEXT NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProjectResourceAssignment_projectId_idx`(`projectId`),
    INDEX `ProjectResourceAssignment_projectTeamId_idx`(`projectTeamId`),
    INDEX `ProjectResourceAssignment_userId_idx`(`userId`),
    INDEX `ProjectResourceAssignment_status_idx`(`status`),
    INDEX `ProjectResourceAssignment_startDate_idx`(`startDate`),
    INDEX `ProjectResourceAssignment_plannedReleaseDate_idx`(`plannedReleaseDate`),
    INDEX `ProjectResourceAssignment_actualReleaseDate_idx`(`actualReleaseDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Project` ADD CONSTRAINT `Project_projectManagerUserId_fkey` FOREIGN KEY (`projectManagerUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Project` ADD CONSTRAINT `Project_deliveryManagerUserId_fkey` FOREIGN KEY (`deliveryManagerUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectTeam` ADD CONSTRAINT `ProjectTeam_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectTeam` ADD CONSTRAINT `ProjectTeam_teamLeadUserId_fkey` FOREIGN KEY (`teamLeadUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_projectTeamId_fkey` FOREIGN KEY (`projectTeamId`) REFERENCES `ProjectTeam`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_assignedByUserId_fkey` FOREIGN KEY (`assignedByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_releaseScheduledByUserId_fkey` FOREIGN KEY (`releaseScheduledByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_releasedByUserId_fkey` FOREIGN KEY (`releasedByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
