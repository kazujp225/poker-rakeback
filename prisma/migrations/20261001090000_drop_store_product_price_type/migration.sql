BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 20260930120000_store_product_quote_pricing で足した priceType 列をやめる。
-- 要見積りは価格 0 で表す（固定価格は1pt以上）。本番に列があっても無くても同じ結果になるよう IF EXISTS を使う。
ALTER TABLE public."store_products"
    DROP CONSTRAINT IF EXISTS "store_products_priceType_check";
ALTER TABLE public."store_products"
    DROP COLUMN IF EXISTS "priceType";

COMMIT;
