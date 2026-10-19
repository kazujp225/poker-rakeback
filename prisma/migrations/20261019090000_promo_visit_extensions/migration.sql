CREATE TABLE "promo_visit_extension_requests" (
    "id" TEXT NOT NULL,
    "promoApplicationId" TEXT NOT NULL,
    "originalEndDate" TEXT NOT NULL,
    "requestedEndDate" TEXT NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedByAdminId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "promo_visit_extension_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_visit_extension_requests_status_check"
      CHECK ("status" IN ('pending', 'approved', 'rejected')),
    CONSTRAINT "promo_visit_extension_requests_date_check"
      CHECK ("originalEndDate" ~ '^\d{4}-\d{2}-\d{2}$'
         AND "requestedEndDate" ~ '^\d{4}-\d{2}-\d{2}$'
         AND "requestedEndDate" > "originalEndDate"),
    CONSTRAINT "promo_visit_extension_requests_promoApplicationId_fkey"
      FOREIGN KEY ("promoApplicationId") REFERENCES "promo_applications"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "promo_visit_extension_requests_promoApplicationId_createdAt_idx"
  ON "promo_visit_extension_requests"("promoApplicationId", "createdAt" DESC);
CREATE INDEX "promo_visit_extension_requests_status_createdAt_idx"
  ON "promo_visit_extension_requests"("status", "createdAt" DESC);
CREATE UNIQUE INDEX "promo_visit_extension_requests_pending_unique"
  ON "promo_visit_extension_requests"("promoApplicationId") WHERE "status" = 'pending';

ALTER TABLE "promo_visit_extension_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "promo_visit_extension_requests" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "promo_visit_extension_requests" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "promo_visit_extension_requests" FROM authenticated;
  END IF;
END $$;
