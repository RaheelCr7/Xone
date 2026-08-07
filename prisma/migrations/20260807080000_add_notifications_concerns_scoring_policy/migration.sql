-- CreateTable
CREATE TABLE `Concern` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `weeklyScoreId` INTEGER NOT NULL,
    `raisedById` INTEGER NOT NULL,
    `note` TEXT NOT NULL,
    `status` ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `resolutionNote` TEXT NULL,
    `resolvedById` INTEGER NULL,
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Concern_weeklyScoreId_idx`(`weeklyScoreId`),
    INDEX `Concern_raisedById_idx`(`raisedById`),
    INDEX `Concern_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `NotificationSetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `eventKey` VARCHAR(191) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `NotificationSetting_eventKey_key`(`eventKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable
CREATE TABLE `ScoringPolicy` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `dangerThresholdPercent` DOUBLE NOT NULL DEFAULT 60,
    `dangerConsecutiveWeeks` INTEGER NOT NULL DEFAULT 2,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- AddForeignKey
ALTER TABLE `Concern` ADD CONSTRAINT `Concern_weeklyScoreId_fkey` FOREIGN KEY (`weeklyScoreId`) REFERENCES `WeeklyScore`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Concern` ADD CONSTRAINT `Concern_raisedById_fkey` FOREIGN KEY (`raisedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Concern` ADD CONSTRAINT `Concern_resolvedById_fkey` FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
