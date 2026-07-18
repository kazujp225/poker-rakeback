-- Older ledger writers did not always set an expiry. Backfill every positive,
-- spendable credit from the later of grant time or the player's last activity.
UPDATE "point_ledger_entries" AS entry
SET "expiresAt" =
  GREATEST(
    entry."effectiveAt",
    entry."createdAt",
    COALESCE(player."lastActiveAt", entry."createdAt")
  ) + INTERVAL '1 year'
FROM "players" AS player
WHERE entry."playerId" = player."id"
  AND entry."pointsDelta" > 0
  AND entry."status" IN ('approved', 'applied')
  AND entry."expiresAt" IS NULL;
