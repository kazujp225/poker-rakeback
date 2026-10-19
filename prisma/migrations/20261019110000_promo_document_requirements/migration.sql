ALTER TABLE "content_items"
  ADD COLUMN "requiresPassport" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "requiresFlightTicket" BOOLEAN NOT NULL DEFAULT true;
