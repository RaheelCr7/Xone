-- AlterTable: Department gains hodId (nullable, not unique -- one User may head many
-- Departments), active (defaults true, matches today's implicit behavior), and kind
-- (nullable -- not inferred for existing departments).
ALTER TABLE `Department` ADD COLUMN `hodId` INTEGER NULL;
ALTER TABLE `Department` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE `Department` ADD COLUMN `kind` ENUM('DEVELOPMENT', 'PMO', 'SHARED_FUNCTION') NULL;
ALTER TABLE `Department` ADD INDEX `Department_hodId_idx` (`hodId`);
ALTER TABLE `Department` ADD CONSTRAINT `Department_hodId_fkey` FOREIGN KEY (`hodId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: Project gains hopUserId (PMO hierarchy's project-level Head of Projects).
ALTER TABLE `Project` ADD COLUMN `hopUserId` INTEGER NULL;
ALTER TABLE `Project` ADD INDEX `Project_hopUserId_idx` (`hopUserId`);
ALTER TABLE `Project` ADD CONSTRAINT `Project_hopUserId_fkey` FOREIGN KEY (`hopUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: ProjectDepartment -- which Department(s)/function(s) participate in a Project.
CREATE TABLE `ProjectDepartment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `projectId` INTEGER NOT NULL,
    `departmentId` INTEGER NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ProjectDepartment_projectId_departmentId_key`(`projectId`, `departmentId`),
    INDEX `ProjectDepartment_departmentId_idx`(`departmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProjectDepartment` ADD CONSTRAINT `ProjectDepartment_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectDepartment` ADD CONSTRAINT `ProjectDepartment_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
