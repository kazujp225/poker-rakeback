BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- M-13①: 改変時刻を追えるようにする（現状 createdAt しか無い）。
ALTER TABLE public."point_ledger_entries"
ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE public."point_purchases"
ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 既存行を埋めたら DB 側の既定値は落とす。
-- Prisma の @updatedAt はアプリ側で値を入れるため、既定値が残ると
-- prisma migrate diff がドリフトとして検出する。
ALTER TABLE public."point_ledger_entries" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE public."point_purchases" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- M-13②: 段階導入として DELETE だけを禁止する。
-- ロール権限の REVOKE と重複するが、トリガはロール変更に依存せず効く二重防御。
CREATE OR REPLACE FUNCTION public.reject_point_ledger_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'point_ledger_entries is append-only; use a reversing entry instead';
END;
$$;

DROP TRIGGER IF EXISTS point_ledger_entries_no_delete ON public."point_ledger_entries";
CREATE TRIGGER point_ledger_entries_no_delete
BEFORE DELETE ON public."point_ledger_entries"
FOR EACH ROW EXECUTE FUNCTION public.reject_point_ledger_delete();

COMMIT;
