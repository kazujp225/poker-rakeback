-- The rate column and foreign key existed before Prisma recorded the original
-- migration in one environment. Backfill separately so partially provisioned
-- databases still receive the intended table-rate assignment.
UPDATE "poker_tables" AS table_row
SET "rateOptionId" = (
  SELECT rate."id"
  FROM "rate_options" AS rate
  WHERE rate."roomId" = table_row."roomId" AND rate."status" = 'active'
  ORDER BY rate."sortOrder" ASC, rate."createdAt" ASC
  LIMIT 1
)
WHERE table_row."rateOptionId" IS NULL;
