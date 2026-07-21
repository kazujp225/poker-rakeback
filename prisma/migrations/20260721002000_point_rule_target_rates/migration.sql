-- A point rule can target multiple rate labels. Keep targetRateLabel as the
-- first selected value so older application versions remain compatible.
ALTER TABLE "point_rules"
ADD COLUMN IF NOT EXISTS "targetRateLabels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "point_rules"
SET "targetRateLabels" = ARRAY[TRIM("targetRateLabel")]::TEXT[]
WHERE "targetRateLabel" IS NOT NULL
  AND TRIM("targetRateLabel") <> ''
  AND COALESCE(cardinality("targetRateLabels"), 0) = 0;
