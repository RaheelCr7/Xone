-- P3 operational hardening: race-safe bootstrap marker and durable
-- notification idempotency identity. Nullable keys preserve ordinary events.
ALTER TABLE `User` ADD COLUMN `bootstrapKey` VARCHAR(191) NULL;
ALTER TABLE `User` ADD UNIQUE INDEX `User_bootstrapKey_key` (`bootstrapKey`);

ALTER TABLE `Notification` ADD COLUMN `idempotencyKey` VARCHAR(191) NULL;
ALTER TABLE `Notification` ADD UNIQUE INDEX `Notification_idempotencyKey_key` (`idempotencyKey`);
