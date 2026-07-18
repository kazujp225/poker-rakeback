-- Preserve the account expiry that applied when points were spent. Refunds
-- must restore that expiry instead of granting a fresh year of validity.
ALTER TABLE "point_purchases"
ADD COLUMN "pointsExpireAt" TIMESTAMP(3);

-- For historical purchases, use the latest expiry of a positive credit that
-- was available when the purchase occurred. The one-year fallback matches the
-- legacy grant policy when no source credit can be identified. Do this before
-- normalizing today's account expiry so later grants do not rewrite the best
-- available approximation of the original purchase-time snapshot.
UPDATE "point_purchases" AS purchase
SET "pointsExpireAt" = COALESCE(
  (
    SELECT MAX(entry."expiresAt")
    FROM "point_ledger_entries" AS entry
    WHERE entry."playerId" = purchase."playerId"
      AND entry."pointsDelta" > 0
      AND entry."status" IN ('approved', 'applied')
      AND entry."effectiveAt" <= purchase."purchasedAt"
      AND entry."expiresAt" > purchase."purchasedAt"
  ),
  purchase."purchasedAt" + INTERVAL '1 year'
)
WHERE purchase."pointsExpireAt" IS NULL;

ALTER TABLE "point_purchases"
ALTER COLUMN "pointsExpireAt" SET NOT NULL;

-- Refunds made by the previous implementation received a fresh year. Restore
-- their purchase-time expiry before normalizing live account credits.
UPDATE "point_ledger_entries" AS refund
SET "expiresAt" = purchase."pointsExpireAt"
FROM "point_purchases" AS purchase
WHERE refund."relatedPurchaseId" = purchase."id"
  AND refund."entryType" = 'purchase_refund'
  AND refund."pointsDelta" > 0
  AND refund."status" IN ('approved', 'applied')
  AND refund."expiresAt" IS DISTINCT FROM purchase."pointsExpireAt";

-- Existing writers historically assigned per-entry expiries. Bring every
-- currently live positive credit for a player to the latest live account
-- expiry, without reviving credits that have already expired.
WITH active_account_expiry AS (
  SELECT
    "playerId",
    MAX("expiresAt") AS "expiresAt"
  FROM "point_ledger_entries"
  WHERE "pointsDelta" > 0
    AND "status" IN ('approved', 'applied', 'pending')
    AND "expiresAt" > CURRENT_TIMESTAMP
  GROUP BY "playerId"
)
UPDATE "point_ledger_entries" AS entry
SET "expiresAt" = account."expiresAt"
FROM active_account_expiry AS account
WHERE entry."playerId" = account."playerId"
  AND entry."pointsDelta" > 0
  AND entry."status" IN ('approved', 'applied', 'pending')
  AND entry."expiresAt" > CURRENT_TIMESTAMP
  AND entry."expiresAt" IS DISTINCT FROM account."expiresAt";
