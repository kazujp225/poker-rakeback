-- Clear stale active markers before assigning one active token per player.
UPDATE "payment_qr_tokens"
SET
  "activePlayerKey" = NULL,
  "activeShortCode" = NULL
WHERE "usedAt" IS NOT NULL
   OR "expiresAt" <= CURRENT_TIMESTAMP;

-- Historical deployments may contain more than one unconsumed token for a
-- player from before activePlayerKey existed. Keep only the newest usable one.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "playerId"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS position
  FROM "payment_qr_tokens"
  WHERE "usedAt" IS NULL
    AND "expiresAt" > CURRENT_TIMESTAMP
)
UPDATE "payment_qr_tokens" AS token
SET
  "expiresAt" = CURRENT_TIMESTAMP,
  "activePlayerKey" = NULL,
  "activeShortCode" = NULL
FROM ranked
WHERE token."id" = ranked."id"
  AND ranked.position > 1;

UPDATE "payment_qr_tokens"
SET
  "activePlayerKey" = "playerId",
  "activeShortCode" = "shortCode"
WHERE "usedAt" IS NULL
  AND "expiresAt" > CURRENT_TIMESTAMP;

-- Direct admin/shop grants created before expiry enforcement receive the same
-- one-year validity policy as new grants.
UPDATE "point_ledger_entries"
SET "expiresAt" = "createdAt" + INTERVAL '1 year'
WHERE "entryType" = 'grant'
  AND "expiresAt" IS NULL
  AND "createdByActorType" IN ('admin', 'shop_staff');
