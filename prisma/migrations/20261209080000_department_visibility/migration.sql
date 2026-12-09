ALTER TABLE `Role` ADD COLUMN `canViewDepartments` BOOLEAN NOT NULL DEFAULT false, ADD COLUMN `canViewAllDepartments` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canViewDepartments` BOOLEAN NOT NULL DEFAULT false, ADD COLUMN `canViewAllDepartments` BOOLEAN NOT NULL DEFAULT false;
UPDATE `Role` SET `canViewDepartments` = true, `canViewAllDepartments` = true WHERE `canManageDepartments` = true;
