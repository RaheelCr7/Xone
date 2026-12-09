-- A leave manager (Super Admin always) can record approved leave for other people and cancel it.
ALTER TABLE `Role` ADD COLUMN `canManageLeave` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `AdminRole` ADD COLUMN `canManageLeave` BOOLEAN NOT NULL DEFAULT false;

-- Long leave recorded on someone's behalf needs a type with no yearly allowance (configurable afterwards).
INSERT IGNORE INTO `LeaveType` (`code`, `name`, `active`, `paid`, `displayOrder`, `createdAt`, `updatedAt`) VALUES
  ('MATERNITY', 'Maternity Leave', true, true, 45, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));
