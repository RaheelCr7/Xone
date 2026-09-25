-- AlterTable
ALTER TABLE `User` ADD COLUMN `adminRoleId` INTEGER NULL;

-- CreateTable
CREATE TABLE `AdminRole` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `canManageUsers` BOOLEAN NOT NULL DEFAULT false,
    `canSuspendUsers` BOOLEAN NOT NULL DEFAULT false,
    `canResetPasswords` BOOLEAN NOT NULL DEFAULT false,
    `canManageAdminRoles` BOOLEAN NOT NULL DEFAULT false,
    `canManageStaffRoles` BOOLEAN NOT NULL DEFAULT false,
    `canManageDepartments` BOOLEAN NOT NULL DEFAULT false,
    `canManageSettings` BOOLEAN NOT NULL DEFAULT false,
    `canViewAuditLog` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AdminRole_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `User_adminRoleId_idx` ON `User`(`adminRoleId`);

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_adminRoleId_fkey` FOREIGN KEY (`adminRoleId`) REFERENCES `AdminRole`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
