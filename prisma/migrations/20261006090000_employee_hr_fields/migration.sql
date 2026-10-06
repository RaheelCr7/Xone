-- AlterTable: HR record fields on User. All nullable and additive; nothing existing changes.
ALTER TABLE `User` ADD COLUMN `employeeNo` VARCHAR(191) NULL;
ALTER TABLE `User` ADD COLUMN `employmentType` ENUM('PERMANENT', 'PROBATION', 'CONTRACT', 'INTERN') NULL;
ALTER TABLE `User` ADD COLUMN `grade` VARCHAR(191) NULL;
CREATE UNIQUE INDEX `User_employeeNo_key` ON `User`(`employeeNo`);
