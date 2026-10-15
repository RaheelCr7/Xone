-- Read-only, versioned identity contract for the separate IT Service Desk app (xone-servicedesk/docs/identity-contract.md).
-- Column whitelists only: NEVER passwordHash, tokens or personal fields the desk does not need.
-- CREATE OR REPLACE so applying this after a hand-made copy (the office server) is harmless.
-- The desk's database login is granted SELECT on these views only, never on the underlying tables.
CREATE OR REPLACE VIEW `sd_identity_v1_meta` AS SELECT 1 AS `contract_version`;

CREATE OR REPLACE VIEW `sd_identity_v1_user` AS
  SELECT `id`, `fullName`, `username`, `email`, `isActive`, `isSuspended`, `isSuperAdmin`, `sessionVersion`,
         `departmentId`, `reportsToId`, `adminRoleId`, `jobTitle`, `employeeNo`
    FROM `User`;

CREATE OR REPLACE VIEW `sd_identity_v1_department` AS
  SELECT `id`, `name`, `hodId`, `unitId`, `active` FROM `Department`;

CREATE OR REPLACE VIEW `sd_identity_v1_unit` AS
  SELECT `id`, `name`, `headUserId` FROM `Unit`;

CREATE OR REPLACE VIEW `sd_identity_v1_admin_role` AS
  SELECT `id`, `name`, `canWorkTickets`, `canViewAllTickets`, `canManageServiceDesk`, `canManageWorkflows`, `canViewDeskReports`
    FROM `AdminRole`;

CREATE OR REPLACE VIEW `sd_identity_v1_holiday` AS
  SELECT `date`, `name` FROM `Holiday`;
