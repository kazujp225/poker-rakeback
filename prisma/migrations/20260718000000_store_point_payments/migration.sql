-- CreateTable
CREATE TABLE "store_products" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "pricePoints" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "stockQuantity" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'active',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdByStaffId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_qr_tokens" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "shortCode" VARCHAR(8) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_qr_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_purchases" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "productCategory" TEXT NOT NULL,
    "pointsUsed" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "paymentNonce" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "processedByStaffId" TEXT NOT NULL,
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedByAdminId" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "point_purchases_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "point_ledger_entries"
ADD COLUMN "relatedPurchaseId" TEXT,
ADD COLUMN "sourceRoomId" TEXT,
ADD COLUMN "createdByActorType" TEXT,
ADD COLUMN "createdByActorId" TEXT;

-- CreateIndex
CREATE INDEX "store_products_roomId_status_sortOrder_idx"
ON "store_products"("roomId", "status", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "payment_qr_tokens_shortCode_key"
ON "payment_qr_tokens"("shortCode");

-- CreateIndex
CREATE INDEX "payment_qr_tokens_playerId_expiresAt_idx"
ON "payment_qr_tokens"("playerId", "expiresAt" DESC);

-- CreateIndex
CREATE INDEX "payment_qr_tokens_expiresAt_usedAt_idx"
ON "payment_qr_tokens"("expiresAt", "usedAt");

-- CreateIndex
CREATE UNIQUE INDEX "point_purchases_paymentNonce_key"
ON "point_purchases"("paymentNonce");

-- CreateIndex
CREATE UNIQUE INDEX "point_purchases_idempotencyKey_key"
ON "point_purchases"("idempotencyKey");

-- CreateIndex
CREATE INDEX "point_purchases_playerId_purchasedAt_idx"
ON "point_purchases"("playerId", "purchasedAt" DESC);

-- CreateIndex
CREATE INDEX "point_purchases_roomId_purchasedAt_idx"
ON "point_purchases"("roomId", "purchasedAt" DESC);

-- CreateIndex
CREATE INDEX "point_ledger_entries_relatedPurchaseId_idx"
ON "point_ledger_entries"("relatedPurchaseId");

-- CreateIndex
CREATE INDEX "point_ledger_entries_sourceRoomId_createdAt_idx"
ON "point_ledger_entries"("sourceRoomId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "store_products"
ADD CONSTRAINT "store_products_roomId_fkey"
FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_qr_tokens"
ADD CONSTRAINT "payment_qr_tokens_playerId_fkey"
FOREIGN KEY ("playerId") REFERENCES "players"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_purchases"
ADD CONSTRAINT "point_purchases_playerId_fkey"
FOREIGN KEY ("playerId") REFERENCES "players"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_purchases"
ADD CONSTRAINT "point_purchases_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "store_products"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_purchases"
ADD CONSTRAINT "point_purchases_roomId_fkey"
FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_purchases"
ADD CONSTRAINT "point_purchases_paymentNonce_fkey"
FOREIGN KEY ("paymentNonce") REFERENCES "payment_qr_tokens"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_ledger_entries"
ADD CONSTRAINT "point_ledger_entries_relatedPurchaseId_fkey"
FOREIGN KEY ("relatedPurchaseId") REFERENCES "point_purchases"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
