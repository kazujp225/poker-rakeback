BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- W-17: 同一国で有効期間が重なるレートを禁止する。
-- 型変更（20260828180000）とは別マイグレーションにして、
-- 重複データで失敗しても型変更まで巻き戻さないようにする。
--
-- 事前に重複と逆転を解消しておくこと:
--   SELECT a.id, b.id FROM exchange_rates a
--   JOIN exchange_rates b ON a."countryId" = b."countryId" AND a.id < b.id
--    AND tsrange(a."effectiveFrom", COALESCE(a."effectiveTo", 'infinity'::timestamp))
--     && tsrange(b."effectiveFrom", COALESCE(b."effectiveTo", 'infinity'::timestamp));
--   SELECT id FROM exchange_rates WHERE "effectiveTo" < "effectiveFrom";
DO $$
DECLARE
  reversed_count INTEGER;
BEGIN
  SELECT count(*) INTO reversed_count
  FROM public."exchange_rates"
  WHERE "effectiveTo" IS NOT NULL AND "effectiveTo" < "effectiveFrom";

  IF reversed_count > 0 THEN
    RAISE EXCEPTION 'exchange_rates has % row(s) with effectiveTo < effectiveFrom', reversed_count;
  END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public."exchange_rates"
DROP CONSTRAINT IF EXISTS "exchange_rates_no_overlap";

ALTER TABLE public."exchange_rates"
ADD CONSTRAINT "exchange_rates_no_overlap"
-- 列は timestamp(3)（without time zone）。tstzrange を使うと
-- timestamp -> timestamptz の暗黙キャストが STABLE 扱いになり、
-- 索引式に使えない（functions in index expression must be marked IMMUTABLE）。
EXCLUDE USING gist (
  "countryId" WITH =,
  tsrange("effectiveFrom", COALESCE("effectiveTo", 'infinity'::timestamp)) WITH &&
);

COMMIT;
