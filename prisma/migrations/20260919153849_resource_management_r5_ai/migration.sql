-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canUseAI` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canUseAIDemandQuery` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canUseAIForecastQuery` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canUseAIProjectQuery` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canUseAIResourceQuery` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `AIInteraction` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `question` TEXT NOT NULL,
    `toolsInvoked` TEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'SUCCESS',
    `provider` VARCHAR(191) NULL,
    `model` VARCHAR(191) NULL,
    `durationMs` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AIInteraction_userId_idx`(`userId`),
    INDEX `AIInteraction_createdAt_idx`(`createdAt`),
    INDEX `AIInteraction_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AIInteraction` ADD CONSTRAINT `AIInteraction_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
