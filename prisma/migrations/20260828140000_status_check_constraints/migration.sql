BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- M-24: 列挙系カラムの値集合を CHECK で統制する。
-- 既存違反があると VALIDATE で失敗するため、まず NOT VALID で追加し、
-- 違反0件を確認してから VALIDATE CONSTRAINT を流す。
ALTER TABLE public."point_ledger_entries"
DROP CONSTRAINT IF EXISTS "point_ledger_entries_status_check";
ALTER TABLE public."point_ledger_entries"
ADD CONSTRAINT "point_ledger_entries_status_check"
CHECK (status IN ('pending', 'approved', 'rejected', 'applied')) NOT VALID;

ALTER TABLE public."point_ledger_entries"
DROP CONSTRAINT IF EXISTS "point_ledger_entries_entry_type_check";
ALTER TABLE public."point_ledger_entries"
ADD CONSTRAINT "point_ledger_entries_entry_type_check"
CHECK ("entryType" IN (
  'grant', 'grant_bonus', 'expire', 'purchase', 'purchase_refund', 'adjust',
  'exchange_reserve', 'exchange_cancel', 'exchange_confirm',
  'point2_activate'
)) NOT VALID;

ALTER TABLE public."sessions"
DROP CONSTRAINT IF EXISTS "sessions_status_check";
ALTER TABLE public."sessions"
ADD CONSTRAINT "sessions_status_check"
CHECK (status IN ('active', 'on_break', 'completed', 'force_closed')) NOT VALID;

ALTER TABLE public."promo_applications"
DROP CONSTRAINT IF EXISTS "promo_applications_admin_status_check";
ALTER TABLE public."promo_applications"
ADD CONSTRAINT "promo_applications_admin_status_check"
CHECK ("adminStatus" IN ('pending', 'approved', 'rejected')) NOT VALID;

ALTER TABLE public."shop_approvals"
DROP CONSTRAINT IF EXISTS "shop_approvals_shop_status_check";
ALTER TABLE public."shop_approvals"
ADD CONSTRAINT "shop_approvals_shop_status_check"
CHECK ("shopStatus" IN ('pending', 'approved', 'rejected')) NOT VALID;

ALTER TABLE public."kyc_verifications"
DROP CONSTRAINT IF EXISTS "kyc_verifications_status_check";
ALTER TABLE public."kyc_verifications"
ADD CONSTRAINT "kyc_verifications_status_check"
CHECK (status IN ('pending', 'approved', 'rejected')) NOT VALID;

ALTER TABLE public."content_items"
DROP CONSTRAINT IF EXISTS "content_items_status_check";
ALTER TABLE public."content_items"
ADD CONSTRAINT "content_items_status_check"
CHECK (status IN ('draft', 'active', 'archived')) NOT VALID;

ALTER TABLE public."content_items"
DROP CONSTRAINT IF EXISTS "content_items_kind_check";
ALTER TABLE public."content_items"
ADD CONSTRAINT "content_items_kind_check"
CHECK (kind IN ('promo', 'ad')) NOT VALID;

COMMIT;
