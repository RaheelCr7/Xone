-- AlterTable
ALTER TABLE `User` ADD COLUMN `discipline` ENUM('BACKEND', 'FRONTEND', 'MOBILE', 'FULL_STACK') NULL;

-- CreateIndex
CREATE INDEX `User_discipline_idx` ON `User`(`discipline`);
