-- AlterTable
ALTER TABLE `AIInteraction` ADD COLUMN `feedback` VARCHAR(191) NULL,
    ADD COLUMN `feedbackAt` DATETIME(3) NULL,
    ADD COLUMN `quickAnswer` BOOLEAN NOT NULL DEFAULT false;
