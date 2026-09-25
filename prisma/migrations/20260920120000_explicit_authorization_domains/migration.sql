-- Preserve the legacy bootstrap root representation during the transition; later
-- role changes do not infer or manufacture root access.
ALTER TABLE `User` ADD COLUMN `isSuperAdmin` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `sessionVersion` INTEGER NOT NULL DEFAULT 0;
-- Fail closed for ambiguous legacy roleless-admin rows. Legitimate roots must
-- be explicitly attested and promoted by an existing root operator after the
-- migration; this avoids blessing accounts created by the old vulnerability.
ALTER TABLE `AdminRole`
 ADD COLUMN `canViewPerformanceSummary` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `canViewPerformanceDetail` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `canViewPerformanceHistory` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `canExportPerformance` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `canManagePerformance` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `canUseAIPerformanceQuery` BOOLEAN NOT NULL DEFAULT false;
