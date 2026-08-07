-- AlterTable
ALTER TABLE `User`
  ADD COLUMN `email` VARCHAR(191) NULL,
  ADD COLUMN `phoneNumber` VARCHAR(191) NULL,
  ADD COLUMN `profileImage` LONGBLOB NULL,
  ADD COLUMN `profileImageMimeType` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `User_email_key` ON `User`(`email`);
