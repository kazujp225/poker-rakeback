BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 商品管理で商品に写真を付けられるようにする。保存値は /api/content/image?key=... の同一オリジンURL。
-- 何度流しても同じ結果になるよう IF NOT EXISTS を使う。
ALTER TABLE public."store_products"
    ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;

COMMIT;
