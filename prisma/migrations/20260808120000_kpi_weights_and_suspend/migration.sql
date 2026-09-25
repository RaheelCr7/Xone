-- Temporary-suspension lockout, distinct from isActive (permanent removal).
ALTER TABLE `User` ADD COLUMN `isSuspended` BOOLEAN NOT NULL DEFAULT false;

-- Per-KPI weighting. Existing KPIs are backfilled with an equal split within
-- their role so today's scoring behavior (unweighted average) is preserved
-- until an admin customizes the weights.
ALTER TABLE `Kpi` ADD COLUMN `weight` DOUBLE NOT NULL DEFAULT 0;

UPDATE `Kpi` k
JOIN (
  SELECT roleId, COUNT(*) AS cnt FROM `Kpi` GROUP BY roleId
) counts ON k.roleId = counts.roleId
SET k.weight = 100.0 / counts.cnt;

-- Historical score items are backfilled the same way, reflecting the equal
-- weighting that was actually in effect when they were scored.
ALTER TABLE `ScoreItem` ADD COLUMN `weight` DOUBLE NOT NULL DEFAULT 0;

UPDATE `ScoreItem` si
JOIN (
  SELECT weeklyScoreId, COUNT(*) AS cnt FROM `ScoreItem` GROUP BY weeklyScoreId
) counts ON si.weeklyScoreId = counts.weeklyScoreId
SET si.weight = 100.0 / counts.cnt;
