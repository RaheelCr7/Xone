ALTER TABLE `ResourceRequestCandidate`
  ADD COLUMN `overallocationConfirmed` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `confirmedMaxAllocation` INTEGER NULL;
