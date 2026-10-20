-- 特典申込の状態に "ended"（期間終了）を加える。
-- 訪問期間が終わった承認済み申込は、再申込のときに "ended" へ移してから新しい申込を作る。
-- 旧 CHECK は pending / approved / rejected だけを許していたため、再申込が DB で必ず失敗していた。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public."promo_applications"
DROP CONSTRAINT IF EXISTS "promo_applications_admin_status_check";
ALTER TABLE public."promo_applications"
ADD CONSTRAINT "promo_applications_admin_status_check"
CHECK ("adminStatus" IN ('pending', 'approved', 'rejected', 'ended')) NOT VALID;
ALTER TABLE public."promo_applications"
VALIDATE CONSTRAINT "promo_applications_admin_status_check";

COMMIT;
