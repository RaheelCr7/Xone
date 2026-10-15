-- AlterTable: IT Service Desk permissions on AdminRole. One clause per statement (TiDB-safe); all default to off.
ALTER TABLE `AdminRole` ADD COLUMN `canWorkTickets` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canViewAllTickets` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canManageServiceDesk` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canManageWorkflows` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canViewDeskReports` BOOLEAN NOT NULL DEFAULT false;
