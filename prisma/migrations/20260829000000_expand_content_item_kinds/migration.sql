BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 適用済みmigrationのchecksumを変えず、アプリが扱う全kindを許可する。
ALTER TABLE public."content_items"
DROP CONSTRAINT IF EXISTS "content_items_kind_check";
ALTER TABLE public."content_items"
ADD CONSTRAINT "content_items_kind_check"
CHECK (kind IN ('promo', 'ad', 'news', 'feature')) NOT VALID;

ALTER TABLE public."content_items"
VALIDATE CONSTRAINT "content_items_kind_check";

-- 20260828140000 は既存データを止めないよう NOT VALID で追加している。
-- preflightで違反0件を確認した後、このforward migrationで検証済みにする。
ALTER TABLE public."point_ledger_entries"
VALIDATE CONSTRAINT "point_ledger_entries_status_check";
ALTER TABLE public."point_ledger_entries"
VALIDATE CONSTRAINT "point_ledger_entries_entry_type_check";
ALTER TABLE public."sessions"
VALIDATE CONSTRAINT "sessions_status_check";
ALTER TABLE public."promo_applications"
VALIDATE CONSTRAINT "promo_applications_admin_status_check";
ALTER TABLE public."shop_approvals"
VALIDATE CONSTRAINT "shop_approvals_shop_status_check";
ALTER TABLE public."kyc_verifications"
VALIDATE CONSTRAINT "kyc_verifications_status_check";
ALTER TABLE public."content_items"
VALIDATE CONSTRAINT "content_items_status_check";

COMMIT;
