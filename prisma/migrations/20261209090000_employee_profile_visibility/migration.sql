ALTER TABLE `Role` ADD COLUMN `canViewEmployeeProfiles` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canViewEmployeeProfiles` BOOLEAN NOT NULL DEFAULT false;
