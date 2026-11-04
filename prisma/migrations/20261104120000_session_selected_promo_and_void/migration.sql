-- 稼働開始時に選んだ特典申込を保存する。既存行は NULL のまま
-- （期間が重なる特典すべてに計上する、変更前の挙動）。
-- 誤った稼働は行を消さず status = voided にする。確定済みポイントは物理削除しない。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

ALTER TABLE public."sessions"
ADD COLUMN IF NOT EXISTS "promoApplicationId" TEXT;

CREATE INDEX IF NOT EXISTS "sessions_promoApplicationId_idx"
ON public."sessions" ("promoApplicationId");

ALTER TABLE public."sessions"
DROP CONSTRAINT IF EXISTS "sessions_promoApplicationId_fkey";
ALTER TABLE public."sessions"
ADD CONSTRAINT "sessions_promoApplicationId_fkey"
FOREIGN KEY ("promoApplicationId") REFERENCES public."promo_applications"("id")
ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE public."sessions"
DROP CONSTRAINT IF EXISTS "sessions_status_check";
ALTER TABLE public."sessions"
ADD CONSTRAINT "sessions_status_check"
CHECK (status IN ('active', 'on_break', 'completed', 'force_closed', 'voided')) NOT VALID;
ALTER TABLE public."sessions"
VALIDATE CONSTRAINT "sessions_status_check";

COMMIT;
