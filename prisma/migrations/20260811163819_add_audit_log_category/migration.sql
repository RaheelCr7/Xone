/*
  Adds `category` to AuditLog, backfilling existing rows by action name
  before enforcing NOT NULL (TiDB/MySQL can't add a required column with
  no default onto a non-empty table in one step).
*/
-- AlterTable (nullable first)
ALTER TABLE `AuditLog` ADD COLUMN `category` ENUM('ADMIN', 'USER') NULL;

-- Backfill: the small set of user-activity actions get USER, everything else is ADMIN
UPDATE `AuditLog`
SET `category` = CASE
  WHEN `action` IN ('SCORE_SUBMITTED', 'SCORE_STEP_APPROVED', 'SCORE_APPROVED', 'SCORE_REJECTED', 'CONCERN_RAISED', 'CONCERN_RESOLVED')
    THEN 'USER'
  ELSE 'ADMIN'
END;

-- Now enforce NOT NULL
ALTER TABLE `AuditLog` MODIFY COLUMN `category` ENUM('ADMIN', 'USER') NOT NULL;

-- CreateIndex
CREATE INDEX `AuditLog_category_idx` ON `AuditLog`(`category`);
