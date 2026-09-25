-- F1 Project & Resource operating model: additive and backward compatible.
-- Adds Development Manager (+ effective-dated history), an assignment-level Team Lead
-- snapshot, and an assignment succession link. No existing column is altered or dropped.

-- AlterTable
ALTER TABLE `Project` ADD COLUMN `developmentManagerUserId` INTEGER NULL;

-- AlterTable
ALTER TABLE `ProjectResourceAssignment` ADD COLUMN `predecessorAssignmentId` INTEGER NULL,
    ADD COLUMN `teamLeadUserId` INTEGER NULL;

-- CreateTable
CREATE TABLE `ProjectDevelopmentManagerPeriod` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `effectiveFrom` DATETIME(3) NOT NULL,
    `effectiveTo` DATETIME(3) NULL,
    `changedByUserId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProjectDevelopmentManagerPeriod_projectId_effectiveFrom_idx`(`projectId`, `effectiveFrom`),
    INDEX `ProjectDevelopmentManagerPeriod_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Project_developmentManagerUserId_idx` ON `Project`(`developmentManagerUserId`);

-- CreateIndex
CREATE INDEX `ProjectResourceAssignment_teamLeadUserId_idx` ON `ProjectResourceAssignment`(`teamLeadUserId`);

-- CreateIndex
CREATE INDEX `ProjectResourceAssignment_predecessorAssignmentId_idx` ON `ProjectResourceAssignment`(`predecessorAssignmentId`);

-- AddForeignKey
ALTER TABLE `Project` ADD CONSTRAINT `Project_developmentManagerUserId_fkey` FOREIGN KEY (`developmentManagerUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectDevelopmentManagerPeriod` ADD CONSTRAINT `ProjectDevelopmentManagerPeriod_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectDevelopmentManagerPeriod` ADD CONSTRAINT `ProjectDevelopmentManagerPeriod_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectDevelopmentManagerPeriod` ADD CONSTRAINT `ProjectDevelopmentManagerPeriod_changedByUserId_fkey` FOREIGN KEY (`changedByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_teamLeadUserId_fkey` FOREIGN KEY (`teamLeadUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_predecessorAssignmentId_fkey` FOREIGN KEY (`predecessorAssignmentId`) REFERENCES `ProjectResourceAssignment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill (idempotent): the Team Lead responsible for an existing assignment is the lead
-- of the project team it already belongs to. Assignments without a team keep NULL.
UPDATE `ProjectResourceAssignment` a
JOIN `ProjectTeam` t ON t.`id` = a.`projectTeamId`
SET a.`teamLeadUserId` = t.`teamLeadUserId`
WHERE a.`teamLeadUserId` IS NULL AND t.`teamLeadUserId` IS NOT NULL;
