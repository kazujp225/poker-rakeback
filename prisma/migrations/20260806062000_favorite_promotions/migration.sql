-- CreateTable
CREATE TABLE "favorite_promotions" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_promotions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "favorite_promotions_playerId_promotionId_key"
ON "favorite_promotions"("playerId", "promotionId");

-- CreateIndex
CREATE INDEX "favorite_promotions_playerId_createdAt_idx"
ON "favorite_promotions"("playerId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "favorite_promotions"
ADD CONSTRAINT "favorite_promotions_playerId_fkey"
FOREIGN KEY ("playerId") REFERENCES "players"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_promotions"
ADD CONSTRAINT "favorite_promotions_promotionId_fkey"
FOREIGN KEY ("promotionId") REFERENCES "content_items"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
