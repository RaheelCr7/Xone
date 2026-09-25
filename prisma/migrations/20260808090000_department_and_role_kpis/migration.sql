-- Split "Designation" into two independent concepts:
--   1. Department (Project Delivery, Project Management, Quality Assurance,
--      Business Analyst, ...) — purely organizational, no KPI relationship.
--   2. KPIs now live directly on Role, since Role already has the exact job
--      titles (Backend Developer, Team Lead Web, ...) that KPI lists are
--      actually about.

-- CreateTable
CREATE TABLE `Department` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Department_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Move the 4 department names that were (incorrectly) created as
-- Designation rows into the new, separate Department table.
INSERT INTO `Department` (`name`, `updatedAt`)
SELECT `name`, NOW(3) FROM `Designation`
WHERE `name` IN ('Project Delivery', 'Project Management', 'Quality Assurance', 'Business Analyst');

-- AlterTable: User gets departmentId, loses designationId
ALTER TABLE `User` ADD COLUMN `departmentId` INTEGER NULL;

UPDATE `User` u
JOIN `Designation` d ON u.designationId = d.id
JOIN `Department` dept ON dept.name = d.name
SET u.departmentId = dept.id;

ALTER TABLE `User` DROP FOREIGN KEY `User_designationId_fkey`;
ALTER TABLE `User` DROP INDEX `User_designationId_idx`;
ALTER TABLE `User` DROP COLUMN `designationId`;

ALTER TABLE `User` ADD CONSTRAINT `User_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX `User_departmentId_idx` ON `User`(`departmentId`);

-- AlterTable: Kpi gets roleId, loses designationId. Existing KPI rows are
-- fanned out to every Role that previously shared their Designation, so no
-- existing per-specialty KPI list is lost.
ALTER TABLE `Kpi` ADD COLUMN `roleId` INTEGER NULL;

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Backend Developer'
SET k.roleId = r.id
WHERE d.name = 'Backend Developer';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Sr Backend Developer'
WHERE d.name = 'Backend Developer';

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Front End Developer'
SET k.roleId = r.id
WHERE d.name = 'Frontend Developer';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Sr Front End Developer'
WHERE d.name = 'Frontend Developer';

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Mobile Developer'
SET k.roleId = r.id
WHERE d.name = 'Mobile Developer';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Sr Mobile Developer'
WHERE d.name = 'Mobile Developer';

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Team Lead Web'
SET k.roleId = r.id
WHERE d.name = 'Team Lead';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Team Lead Backend'
WHERE d.name = 'Team Lead';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Team Lead Mobile'
WHERE d.name = 'Team Lead';

INSERT INTO `Kpi` (`roleId`, `designationId`, `text`, `order`, `createdAt`, `updatedAt`)
SELECT r.id, k.designationId, k.text, k.`order`, NOW(3), NOW(3)
FROM `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Sr Team Lead'
WHERE d.name = 'Team Lead';

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Development Manager'
SET k.roleId = r.id
WHERE d.name = 'Dev Manager';

UPDATE `Kpi` k
JOIN `Designation` d ON k.designationId = d.id
JOIN `Role` r ON r.name = 'Head Of Digital Delivery'
SET k.roleId = r.id
WHERE d.name = 'Delivery Head';

ALTER TABLE `Kpi` DROP FOREIGN KEY `Kpi_designationId_fkey`;
ALTER TABLE `Kpi` DROP INDEX `Kpi_designationId_idx`;
ALTER TABLE `Kpi` DROP COLUMN `designationId`;

ALTER TABLE `Kpi` MODIFY COLUMN `roleId` INTEGER NOT NULL;
ALTER TABLE `Kpi` ADD CONSTRAINT `Kpi_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX `Kpi_roleId_idx` ON `Kpi`(`roleId`);

-- DropTable
DROP TABLE `Designation`;
