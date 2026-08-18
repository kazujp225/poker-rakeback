ALTER TABLE "poker_tables"
ADD COLUMN IF NOT EXISTS "rateOptionId" TEXT;

CREATE INDEX IF NOT EXISTS "poker_tables_rateOptionId_idx"
ON "poker_tables" ("rateOptionId");

ALTER TABLE "poker_tables"
ADD CONSTRAINT "poker_tables_rateOptionId_fkey"
FOREIGN KEY ("rateOptionId") REFERENCES "rate_options"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- 既存テーブルは店舗内で最初に有効化されたレートを初期値にする。
UPDATE "poker_tables" AS table_row
SET "rateOptionId" = (
  SELECT rate."id"
  FROM "rate_options" AS rate
  WHERE rate."roomId" = table_row."roomId" AND rate."status" = 'active'
  ORDER BY rate."sortOrder" ASC, rate."createdAt" ASC
  LIMIT 1
)
WHERE table_row."rateOptionId" IS NULL;
