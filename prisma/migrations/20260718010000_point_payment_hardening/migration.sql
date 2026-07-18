-- Add replay/idempotency hardening without removing legacy data.
ALTER TABLE "point_ledger_entries"
ADD COLUMN "idempotencyKey" TEXT;

ALTER TABLE "payment_qr_tokens"
ADD COLUMN "activePlayerKey" TEXT;

ALTER TABLE "point_purchases"
ADD COLUMN "requestHash" TEXT;

UPDATE "point_purchases"
SET "requestHash" = 'legacy:' || "id"
WHERE "requestHash" IS NULL;

ALTER TABLE "point_purchases"
ALTER COLUMN "requestHash" SET NOT NULL;

CREATE UNIQUE INDEX "point_ledger_entries_idempotencyKey_key"
ON "point_ledger_entries"("idempotencyKey");

CREATE UNIQUE INDEX "payment_qr_tokens_activePlayerKey_key"
ON "payment_qr_tokens"("activePlayerKey");
