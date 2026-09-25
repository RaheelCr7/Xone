-- Preserve historical records when a parent project, staff role, template, or request is deleted.
ALTER TABLE `KpiTemplate` DROP FOREIGN KEY `KpiTemplate_roleId_fkey`;
ALTER TABLE `KpiTemplate` ADD CONSTRAINT `KpiTemplate_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WeeklyScore` DROP FOREIGN KEY `WeeklyScore_templateId_fkey`;
ALTER TABLE `WeeklyScore` ADD CONSTRAINT `WeeklyScore_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `KpiTemplate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProjectTeam` DROP FOREIGN KEY `ProjectTeam_projectId_fkey`;
ALTER TABLE `ProjectTeam` ADD CONSTRAINT `ProjectTeam_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProjectResourceAssignment` DROP FOREIGN KEY `ProjectResourceAssignment_projectId_fkey`;
ALTER TABLE `ProjectResourceAssignment` ADD CONSTRAINT `ProjectResourceAssignment_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ResourceRequest` DROP FOREIGN KEY `ResourceRequest_projectId_fkey`;
ALTER TABLE `ResourceRequest` ADD CONSTRAINT `ResourceRequest_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ResourceRequestCandidate` DROP FOREIGN KEY `ResourceRequestCandidate_resourceRequestId_fkey`;
ALTER TABLE `ResourceRequestCandidate` ADD CONSTRAINT `ResourceRequestCandidate_resourceRequestId_fkey` FOREIGN KEY (`resourceRequestId`) REFERENCES `ResourceRequest`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
