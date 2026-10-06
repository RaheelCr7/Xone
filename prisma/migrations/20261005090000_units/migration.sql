-- CreateTable: Unit -- a business unit that Departments and Projects belong to.
CREATE TABLE `Unit` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `tone` VARCHAR(191) NOT NULL DEFAULT 'indigo',
    `headUserId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Unit_name_key`(`name`),
    INDEX `Unit_headUserId_idx`(`headUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Unit` ADD CONSTRAINT `Unit_headUserId_fkey` FOREIGN KEY (`headUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: Department and Project each belong to (at most) one Unit.
ALTER TABLE `Department` ADD COLUMN `unitId` INTEGER NULL;
ALTER TABLE `Department` ADD INDEX `Department_unitId_idx` (`unitId`);
ALTER TABLE `Department` ADD CONSTRAINT `Department_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `Project` ADD COLUMN `unitId` INTEGER NULL;
ALTER TABLE `Project` ADD INDEX `Project_unitId_idx` (`unitId`);
ALTER TABLE `Project` ADD CONSTRAINT `Project_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed the five units. Everything that exists today belongs to Project Delivery.
INSERT INTO `Unit` (`name`, `sortOrder`, `tone`, `updatedAt`) VALUES ('Project Delivery', 1, 'indigo', NOW(3));
INSERT INTO `Unit` (`name`, `sortOrder`, `tone`, `updatedAt`) VALUES ('Shared Services', 2, 'green', NOW(3));
INSERT INTO `Unit` (`name`, `sortOrder`, `tone`, `updatedAt`) VALUES ('Sales', 3, 'coral', NOW(3));
INSERT INTO `Unit` (`name`, `sortOrder`, `tone`, `updatedAt`) VALUES ('Managed Services', 4, 'pink', NOW(3));
INSERT INTO `Unit` (`name`, `sortOrder`, `tone`, `updatedAt`) VALUES ('Management', 5, 'gray', NOW(3));

UPDATE `Department` SET `unitId` = (SELECT `id` FROM `Unit` WHERE `name` = 'Project Delivery') WHERE `unitId` IS NULL;
UPDATE `Project` SET `unitId` = (SELECT `id` FROM `Unit` WHERE `name` = 'Project Delivery') WHERE `unitId` IS NULL;
