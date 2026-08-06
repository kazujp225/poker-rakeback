-- Point grants are configured per promotion content item. Existing promotions
-- receive their own campaign and a copy of the current default continuous rule
-- so the migration does not remove the reward that players already expect.
ALTER TABLE "campaigns"
ADD COLUMN IF NOT EXISTS "promotionId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "campaigns_promotionId_key"
ON "campaigns"("promotionId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'campaigns_promotionId_fkey'
  ) THEN
    ALTER TABLE "campaigns"
    ADD CONSTRAINT "campaigns_promotionId_fkey"
    FOREIGN KEY ("promotionId") REFERENCES "content_items"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

INSERT INTO "campaigns" (
  "id",
  "promotionId",
  "name",
  "description",
  "startDate",
  "endDate",
  "status",
  "createdAt"
)
SELECT
  'promo-campaign-' || content."id",
  content."id",
  content."title",
  'コンテンツ管理で設定するプロモーションポイント',
  COALESCE(TO_CHAR(content."displayStart", 'YYYY-MM-DD'), '2026-01-01'),
  COALESCE(TO_CHAR(content."displayEnd", 'YYYY-MM-DD'), '2099-12-31'),
  CASE content."status"
    WHEN 'active' THEN 'active'
    WHEN 'archived' THEN 'ended'
    ELSE 'draft'
  END,
  content."createdAt"
FROM "content_items" AS content
WHERE content."kind" = 'promo'
  AND NOT EXISTS (
    SELECT 1 FROM "campaigns" AS campaign
    WHERE campaign."promotionId" = content."id"
  );

INSERT INTO "point_rules" (
  "id",
  "campaignId",
  "type",
  "targetRoomId",
  "targetRateLabel",
  "targetRateLabels",
  "params",
  "status",
  "createdAt"
)
SELECT
  'promo-rule-' || content."id",
  'promo-campaign-' || content."id",
  'continuous',
  NULL,
  NULL,
  ARRAY[]::TEXT[],
  COALESCE(
    (
      SELECT source_rule."params"
      FROM "point_rules" AS source_rule
      INNER JOIN "campaigns" AS source_campaign
        ON source_campaign."id" = source_rule."campaignId"
      WHERE source_rule."type" = 'continuous'
        AND source_rule."status" = 'active'
        AND source_campaign."promotionId" IS NULL
      ORDER BY source_rule."createdAt" ASC
      LIMIT 1
    ),
    '{"minutesPerPoint":6,"pointsPerUnit":1}'::JSONB
  ),
  'active',
  content."createdAt"
FROM "content_items" AS content
WHERE content."kind" = 'promo'
  AND NOT EXISTS (
    SELECT 1 FROM "point_rules" AS rule
    WHERE rule."campaignId" = 'promo-campaign-' || content."id"
  );
