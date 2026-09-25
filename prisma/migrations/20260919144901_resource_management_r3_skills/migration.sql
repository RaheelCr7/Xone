-- AlterTable
ALTER TABLE `AdminRole` ADD COLUMN `canManageResourceSkills` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canManageSkills` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `canViewSkillsMatrix` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `Skill` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` ENUM('PROGRAMMING_LANGUAGE', 'FRAMEWORK', 'DATABASE', 'CLOUD', 'PRODUCT', 'DOMAIN', 'METHODOLOGY', 'TOOL', 'FUNCTIONAL', 'MANAGEMENT', 'OTHER') NOT NULL DEFAULT 'OTHER',
    `description` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdBy` INTEGER NULL,
    `updatedBy` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Skill_code_key`(`code`),
    UNIQUE INDEX `Skill_name_key`(`name`),
    INDEX `Skill_category_idx`(`category`),
    INDEX `Skill_active_idx`(`active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserSkill` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `skillId` INTEGER NOT NULL,
    `proficiencyLevel` ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT') NOT NULL DEFAULT 'INTERMEDIATE',
    `yearsExperience` INTEGER NOT NULL DEFAULT 0,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `lastUsedDate` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `UserSkill_skillId_idx`(`skillId`),
    INDEX `UserSkill_proficiencyLevel_idx`(`proficiencyLevel`),
    UNIQUE INDEX `UserSkill_userId_skillId_key`(`userId`, `skillId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ResourceRequestSkill` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `resourceRequestId` INTEGER NOT NULL,
    `skillId` INTEGER NOT NULL,
    `minimumProficiency` ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT') NOT NULL DEFAULT 'INTERMEDIATE',
    `minimumYearsExperience` INTEGER NOT NULL DEFAULT 0,
    `requirementType` ENUM('REQUIRED', 'PREFERRED') NOT NULL DEFAULT 'REQUIRED',
    `weight` DOUBLE NOT NULL DEFAULT 1.0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ResourceRequestSkill_skillId_idx`(`skillId`),
    UNIQUE INDEX `ResourceRequestSkill_resourceRequestId_skillId_key`(`resourceRequestId`, `skillId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `UserSkill` ADD CONSTRAINT `UserSkill_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserSkill` ADD CONSTRAINT `UserSkill_skillId_fkey` FOREIGN KEY (`skillId`) REFERENCES `Skill`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequestSkill` ADD CONSTRAINT `ResourceRequestSkill_resourceRequestId_fkey` FOREIGN KEY (`resourceRequestId`) REFERENCES `ResourceRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResourceRequestSkill` ADD CONSTRAINT `ResourceRequestSkill_skillId_fkey` FOREIGN KEY (`skillId`) REFERENCES `Skill`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
