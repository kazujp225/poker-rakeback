-- 管理者が特典申込の訪問期間を変更した記録（監査用）。
-- 訪問期間はポイント付与と稼働レポートの対象日を決めるため、誰がいつ何から何へ変えたかを残す。
-- promo_applications への外部キー追加は申込の書き込みと短時間競合するため、待ち時間を区切る。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE "promo_application_period_changes" (
    "id" TEXT NOT NULL,
    "promoApplicationId" TEXT NOT NULL,
    "previousStartDate" TEXT NOT NULL,
    "previousEndDate" TEXT NOT NULL,
    "newStartDate" TEXT NOT NULL,
    "newEndDate" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "changedByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promo_application_period_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_application_period_changes_reason_length_check" CHECK (char_length("reason") BETWEEN 1 AND 500)
);

CREATE INDEX "promo_application_period_changes_promoApplicationId_created_idx"
  ON "promo_application_period_changes"("promoApplicationId", "createdAt" DESC);

ALTER TABLE "promo_application_period_changes" ADD CONSTRAINT "promo_application_period_changes_promoApplicationId_fkey" FOREIGN KEY ("promoApplicationId") REFERENCES "promo_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "promo_application_period_changes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "promo_application_period_changes" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "promo_application_period_changes" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "promo_application_period_changes" FROM authenticated;
  END IF;
END $$;

COMMIT;
