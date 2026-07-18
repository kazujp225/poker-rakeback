-- Keep a unique code only while a token is active. Historical tokens retain
-- their displayed code for audit, but no longer reserve the 8-digit namespace.
ALTER TABLE "payment_qr_tokens"
ADD COLUMN "activeShortCode" VARCHAR(8);

UPDATE "payment_qr_tokens"
SET "activeShortCode" = "shortCode"
WHERE "usedAt" IS NULL
  AND "expiresAt" > CURRENT_TIMESTAMP;

DROP INDEX "payment_qr_tokens_shortCode_key";

CREATE INDEX "payment_qr_tokens_shortCode_idx"
ON "payment_qr_tokens"("shortCode");

CREATE UNIQUE INDEX "payment_qr_tokens_activeShortCode_key"
ON "payment_qr_tokens"("activeShortCode");
