-- F3 Leave & Availability: additive only. New tables (LeaveType, LeaveRequest) and two new
-- AdminRole capability columns. No existing table content, F1 assignment or F2 review is touched.

-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canManageLeaveTypes` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewAllLeave` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `LeaveType` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `paid` BOOLEAN NOT NULL DEFAULT true,
    `displayOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LeaveType_code_key`(`code`),
    UNIQUE INDEX `LeaveType_name_key`(`name`),
    INDEX `LeaveType_active_displayOrder_idx`(`active`, `displayOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LeaveRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `leaveTypeId` INTEGER NOT NULL,
    `startDate` DATETIME(3) NOT NULL,
    `endDate` DATETIME(3) NOT NULL,
    `startPortion` ENUM('FULL_DAY', 'FIRST_HALF', 'SECOND_HALF') NOT NULL DEFAULT 'FULL_DAY',
    `endPortion` ENUM('FULL_DAY', 'FIRST_HALF', 'SECOND_HALF') NOT NULL DEFAULT 'FULL_DAY',
    `reason` TEXT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `approverId` INTEGER NULL,
    `approverSource` VARCHAR(191) NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `decidedAt` DATETIME(3) NULL,
    `decidedById` INTEGER NULL,
    `decisionComment` TEXT NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancelledById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LeaveRequest_userId_status_idx`(`userId`, `status`),
    INDEX `LeaveRequest_approverId_status_idx`(`approverId`, `status`),
    INDEX `LeaveRequest_status_startDate_endDate_idx`(`status`, `startDate`, `endDate`),
    INDEX `LeaveRequest_leaveTypeId_idx`(`leaveTypeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_leaveTypeId_fkey` FOREIGN KEY (`leaveTypeId`) REFERENCES `LeaveType`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_approverId_fkey` FOREIGN KEY (`approverId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LeaveRequest` ADD CONSTRAINT `LeaveRequest_cancelledById_fkey` FOREIGN KEY (`cancelledById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Default leave types (configurable afterwards; nothing in the application depends on these names).
INSERT IGNORE INTO `LeaveType` (`code`, `name`, `active`, `paid`, `displayOrder`, `createdAt`, `updatedAt`) VALUES
  ('ANNUAL', 'Annual Leave', true, true, 10, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('SICK',   'Sick Leave',   true, true, 20, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('CASUAL', 'Casual Leave', true, true, 30, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('UNPAID', 'Unpaid Leave', true, false, 40, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('OTHER',  'Other',        true, true, 50, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));
