-- Bind QR grants to the exact one-time token used for the request.
ALTER TABLE "point_ledger_entries"
ADD COLUMN "sourcePaymentTokenId" TEXT;

ALTER TABLE "point_purchases"
ADD COLUMN "stockConsumed" BOOLEAN NOT NULL DEFAULT false;

UPDATE "point_purchases" AS purchase
SET "stockConsumed" = true
FROM "store_products" AS product
WHERE purchase."productId" = product."id"
  AND product."stockQuantity" IS NOT NULL;

CREATE INDEX "point_ledger_entries_sourcePaymentTokenId_idx"
ON "point_ledger_entries"("sourcePaymentTokenId");

ALTER TABLE "point_ledger_entries"
ADD CONSTRAINT "point_ledger_entries_sourcePaymentTokenId_fkey"
FOREIGN KEY ("sourcePaymentTokenId")
REFERENCES "payment_qr_tokens"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

-- Persist manual-code attempt counters so throttling works across app instances.
CREATE TABLE "payment_code_rate_limits" (
    "staffId" TEXT NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_code_rate_limits_pkey" PRIMARY KEY ("staffId")
);

ALTER TABLE "payment_code_rate_limits"
ADD CONSTRAINT "payment_code_rate_limits_staffId_fkey"
FOREIGN KEY ("staffId")
REFERENCES "shop_staffs"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
