-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canViewCapacity` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewDemandAnalytics` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewForecast` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewUtilization` BOOLEAN NOT NULL DEFAULT false;
