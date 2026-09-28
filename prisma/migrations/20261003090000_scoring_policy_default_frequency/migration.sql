-- AlterTable
ALTER TABLE `ScoringPolicy` ADD COLUMN `defaultReviewFrequency` ENUM('WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL') NOT NULL DEFAULT 'WEEKLY';
