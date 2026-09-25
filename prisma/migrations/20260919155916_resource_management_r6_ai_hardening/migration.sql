-- AlterTable
ALTER TABLE `AIInteraction` ADD COLUMN `errorCode` VARCHAR(191) NULL,
    ADD COLUMN `inputTokens` INTEGER NULL,
    ADD COLUMN `outputTokens` INTEGER NULL,
    ADD COLUMN `toolCallCount` INTEGER NOT NULL DEFAULT 0;
