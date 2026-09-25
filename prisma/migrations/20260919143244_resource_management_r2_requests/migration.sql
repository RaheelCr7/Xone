-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canCreateRequest` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canManageRequests` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canProposeCandidates` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewAllRequests` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `ProjectResourceAssignment` ADD COLUMN `resourceRequestId` INTEGER NULL;

-- CreateTable
CREATE TABLE `ResourceRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectId` INTEGER NOT NULL,
    `projectTeamId` INTEGER NULL,
    `requestedByUserId` INTEGER NOT NULL,
    `requiredStaffRoleId` INTEGER NULL,
    `requestedProjectRole` VARCHAR(191) NULL,
    `numberOfResources` INTEGER NOT NULL DEFAULT 1,
    `allocationPercentage` INTEGER NOT NULL DEFAULT 100,
    `requiredFromDate` DATETIME(3) NOT NULL,
    `requiredUntilDate` DATETIME(3) NOT NULL,
    `priority` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'MEDIUM',
    `reason` TEXT NULL,
    `comments` TEXT NULL,
    `status` ENUM('REQUESTED', 'UNDER_REVIEW', 'PARTIALLY_FULFILLED', 'FULFILLED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `reviewedByUserId` INTEGER NULL,
    `reviewedAt` DATETIME(3) NULL,
    `rejectionReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ResourceRequest_projectId_idx`(`projectId`),
    INDEX `ResourceRequest_projectTeamId_idx`(`projectTeamId`),
    INDEX `ResourceRequest_requestedByUserId_idx`(`requestedByUserId`),
    INDEX `ResourceRequest_requiredStaffRoleId_idx`(`requiredStaffRoleId`),
    INDEX `ResourceRequest_status_idx`(`status`),
    INDEX `ResourceRequest_priority_idx`(`priority`),
    INDEX `ResourceRequest_requiredFromDate_idx`(`requiredFromDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ResourceRequestCandidate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `resourceRequestId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `proposedAllocationPercentage` INTEGER NOT NULL DEFAULT 100,
    `proposedStartDate` DATETIME(3) NULL,
    `proposedEndDate` DATETIME(3) NULL,
    `status` ENUM('PROPOSED', 'SELECTED', 'REJECTED', 'ALLOCATED', 'WITHDRAWN') NOT NULL DEFAULT 'PROPOSED',
    `proposedByUserId` INTEGER NULL,
    `proposedAt` DATETIME(3) NULL,
    `comments` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ResourceRequestCandidate_resourceRequestId_idx`(`resourceRequestId`),
    INDEX `ResourceRequestCandidate_userId_idx`(`userId`),
    INDEX `ResourceRequestCandidate_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `ProjectResourceAssignment_resourceRequestId_idx` ON `ProjectResourceAssignment`(`resourceRequestId`);

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_resourceRequestId_fkey` FOREIGN KEY (`resourceRequestId`) REFERENCES `ResourceRequest`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_projectTeamId_fkey` FOREIGN KEY (`projectTeamId`) REFERENCES `ProjectTeam`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_requestedByUserId_fkey` FOREIGN KEY (`requestedByUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_requiredStaffRoleId_fkey` FOREIGN KEY (`requiredStaffRoleId`) REFERENCES `Role`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_reviewedByUserId_fkey` FOREIGN KEY (`reviewedByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequestCandidate` ADD CONSTRAINT `ResourceRequestCandidate_resourceRequestId_fkey` FOREIGN KEY (`resourceRequestId`) REFERENCES `ResourceRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequestCandidate` ADD CONSTRAINT `ResourceRequestCandidate_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequestCandidate` ADD CONSTRAINT `ResourceRequestCandidate_proposedByUserId_fkey` FOREIGN KEY (`proposedByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
