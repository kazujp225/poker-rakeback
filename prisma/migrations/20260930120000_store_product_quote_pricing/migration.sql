BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 高額な宿泊などを「要見積り」で出せるようにする。
-- fixed: 決まったポイント数で販売。quote: 金額は希望日などを相談のうえ、決済時に店舗が入力する。
ALTER TABLE public."store_products"
    ADD COLUMN IF NOT EXISTS "priceType" TEXT NOT NULL DEFAULT 'fixed';

ALTER TABLE public."store_products"
    DROP CONSTRAINT IF EXISTS "store_products_priceType_check";
ALTER TABLE public."store_products"
    ADD CONSTRAINT "store_products_priceType_check"
    CHECK ("priceType" IN ('fixed', 'quote'));

COMMIT;
