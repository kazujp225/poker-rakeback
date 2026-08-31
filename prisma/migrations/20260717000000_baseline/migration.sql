-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "countries" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(2) NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poker_rooms" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "poker_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poker_tables" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seatCount" INTEGER NOT NULL DEFAULT 9,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "poker_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_options" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "realNameAlpha" TEXT NOT NULL,
    "dateOfBirth" TEXT NOT NULL,
    "screenName" TEXT NOT NULL,
    "phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "registrationStage" TEXT NOT NULL DEFAULT 'tier1',
    "lastActiveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_staffs" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_staffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "totalPlayMinutes" INTEGER,
    "totalBreakMinutes" INTEGER,
    "endedByActorType" TEXT,
    "endedByActorId" TEXT,
    "currentTableId" TEXT,
    "currentRateLabel" TEXT,
    "currentRateAmountMinor" INTEGER,
    "currentCurrencyCode" VARCHAR(3),
    "currentSeatNo" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_events" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "tableId" TEXT,
    "rateLabel" TEXT,
    "rateAmountMinor" INTEGER,
    "currencyCode" VARCHAR(3),
    "seatNo" INTEGER,
    "performedByActorType" TEXT NOT NULL,
    "performedByActorId" TEXT NOT NULL,
    "editedByActorType" TEXT,
    "editedByActorId" TEXT,
    "editedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_rules" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "targetRoomId" TEXT,
    "targetRateLabel" TEXT,
    "params" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_ledger_entries" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "entryType" TEXT NOT NULL,
    "pointsDelta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "coolStartAt" TIMESTAMP(3),
    "relatedSessionId" TEXT,
    "relatedRuleId" TEXT,
    "relatedExchangeId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "approvedByActorType" TEXT,
    "approvedByActorId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "sourceCurrencyCode" VARCHAR(3),
    "sourceAmountMinor" INTEGER,
    "appliedExchangeRate" DOUBLE PRECISION,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unapproved_point_allocations" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "totalPoints" INTEGER NOT NULL,
    "remainingPoints" INTEGER NOT NULL,
    "pointsPerHour" INTEGER NOT NULL,
    "requiredHours" INTEGER NOT NULL,
    "completedHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unapproved_point_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "pointsPerCurrencyUnit" DOUBLE PRECISION NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "createdByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_applications" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "promotionId" TEXT,
    "countryId" TEXT NOT NULL,
    "passportImageKey" TEXT NOT NULL,
    "flightTicketImageKey" TEXT NOT NULL,
    "visitStartDate" TEXT NOT NULL,
    "visitEndDate" TEXT NOT NULL,
    "adminStatus" TEXT NOT NULL DEFAULT 'pending',
    "adminReviewedAt" TIMESTAMP(3),
    "adminReviewedByAdminId" TEXT,
    "adminRejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promo_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_approvals" (
    "id" TEXT NOT NULL,
    "promoApplicationId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "shopStatus" TEXT NOT NULL DEFAULT 'pending',
    "shopReviewedAt" TIMESTAMP(3),
    "shopReviewedByStaffId" TEXT,
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kyc_verifications" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "passportImageKey" TEXT NOT NULL,
    "selfieImageKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedAt" TIMESTAMP(3),
    "reviewedByAdminId" TEXT,
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kyc_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_inquiries" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "subject" TEXT,
    "promotionId" TEXT,
    "promotionTitle" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_items" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'promo',
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "body" TEXT,
    "imageUrl" TEXT,
    "linkUrl" TEXT,
    "sponsor" TEXT,
    "placement" TEXT NOT NULL DEFAULT 'inline',
    "displayStart" TIMESTAMP(3),
    "displayEnd" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_availabilities" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "timeSlots" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_cards" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "cardNumber" TEXT NOT NULL,
    "registeredByActorType" TEXT NOT NULL,
    "registeredByActorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_menus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "pricePoints" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exchange_menus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_exchange_requests" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "menuId" TEXT NOT NULL,
    "pointsUsed" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "verificationCode" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "processedByAdminId" TEXT,
    "note" TEXT,

    CONSTRAINT "point_exchange_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimate_responses" (
    "id" TEXT NOT NULL,
    "respondentName" TEXT,
    "note" TEXT,
    "selections" JSONB NOT NULL,
    "neededIds" TEXT[],
    "totalCount" INTEGER NOT NULL,
    "phase2Cost" DOUBLE PRECISION NOT NULL,
    "extraCost" DOUBLE PRECISION NOT NULL,
    "totalCost" DOUBLE PRECISION NOT NULL,
    "totalMonths" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "countries_code_key" ON "countries"("code");

-- CreateIndex
CREATE INDEX "poker_rooms_countryId_status_idx" ON "poker_rooms"("countryId", "status");

-- CreateIndex
CREATE INDEX "poker_tables_roomId_status_idx" ON "poker_tables"("roomId", "status");

-- CreateIndex
CREATE INDEX "rate_options_roomId_status_idx" ON "rate_options"("roomId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rate_options_roomId_label_key" ON "rate_options"("roomId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "players_email_key" ON "players"("email");

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_key" ON "admins"("email");

-- CreateIndex
CREATE UNIQUE INDEX "shop_staffs_email_key" ON "shop_staffs"("email");

-- CreateIndex
CREATE INDEX "sessions_roomId_status_idx" ON "sessions"("roomId", "status");

-- CreateIndex
CREATE INDEX "sessions_playerId_status_idx" ON "sessions"("playerId", "status");

-- CreateIndex
CREATE INDEX "session_events_sessionId_occurredAt_idx" ON "session_events"("sessionId", "occurredAt");

-- CreateIndex
CREATE INDEX "point_ledger_entries_playerId_createdAt_idx" ON "point_ledger_entries"("playerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "point_ledger_entries_status_entryType_idx" ON "point_ledger_entries"("status", "entryType");

-- CreateIndex
CREATE INDEX "unapproved_point_allocations_playerId_status_idx" ON "unapproved_point_allocations"("playerId", "status");

-- CreateIndex
CREATE INDEX "exchange_rates_countryId_effectiveFrom_idx" ON "exchange_rates"("countryId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "promo_applications_playerId_adminStatus_idx" ON "promo_applications"("playerId", "adminStatus");

-- CreateIndex
CREATE INDEX "promo_applications_playerId_promotionId_adminStatus_idx" ON "promo_applications"("playerId", "promotionId", "adminStatus");

-- CreateIndex
CREATE INDEX "promo_applications_adminStatus_createdAt_idx" ON "promo_applications"("adminStatus", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "shop_approvals_promoApplicationId_idx" ON "shop_approvals"("promoApplicationId");

-- CreateIndex
CREATE INDEX "shop_approvals_roomId_shopStatus_idx" ON "shop_approvals"("roomId", "shopStatus");

-- CreateIndex
CREATE INDEX "kyc_verifications_playerId_status_idx" ON "kyc_verifications"("playerId", "status");

-- CreateIndex
CREATE INDEX "kyc_verifications_status_createdAt_idx" ON "kyc_verifications"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "contact_inquiries_createdAt_idx" ON "contact_inquiries"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "content_items_status_sortOrder_idx" ON "content_items"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "player_availabilities_playerId_endDate_idx" ON "player_availabilities"("playerId", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "player_cards_playerId_roomId_key" ON "player_cards"("playerId", "roomId");

-- CreateIndex
CREATE INDEX "point_exchange_requests_playerId_idx" ON "point_exchange_requests"("playerId");

-- CreateIndex
CREATE INDEX "point_exchange_requests_status_idx" ON "point_exchange_requests"("status");

-- CreateIndex
CREATE INDEX "estimate_responses_createdAt_idx" ON "estimate_responses"("createdAt" DESC);

-- AddForeignKey
ALTER TABLE "poker_rooms" ADD CONSTRAINT "poker_rooms_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poker_tables" ADD CONSTRAINT "poker_tables_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate_options" ADD CONSTRAINT "rate_options_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_staffs" ADD CONSTRAINT "shop_staffs_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_currentTableId_fkey" FOREIGN KEY ("currentTableId") REFERENCES "poker_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_events" ADD CONSTRAINT "session_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_rules" ADD CONSTRAINT "point_rules_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_ledger_entries" ADD CONSTRAINT "point_ledger_entries_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_ledger_entries" ADD CONSTRAINT "point_ledger_entries_relatedSessionId_fkey" FOREIGN KEY ("relatedSessionId") REFERENCES "sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_ledger_entries" ADD CONSTRAINT "point_ledger_entries_relatedRuleId_fkey" FOREIGN KEY ("relatedRuleId") REFERENCES "point_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unapproved_point_allocations" ADD CONSTRAINT "unapproved_point_allocations_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_applications" ADD CONSTRAINT "promo_applications_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_applications" ADD CONSTRAINT "promo_applications_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "content_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_approvals" ADD CONSTRAINT "shop_approvals_promoApplicationId_fkey" FOREIGN KEY ("promoApplicationId") REFERENCES "promo_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kyc_verifications" ADD CONSTRAINT "kyc_verifications_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_cards" ADD CONSTRAINT "player_cards_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_cards" ADD CONSTRAINT "player_cards_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "poker_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_exchange_requests" ADD CONSTRAINT "point_exchange_requests_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_exchange_requests" ADD CONSTRAINT "point_exchange_requests_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "exchange_menus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

