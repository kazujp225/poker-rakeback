BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- W-16: 期間の逆転と不正フォーマットを DB でも禁止する。
-- ISO 日付文字列は辞書順と時系列順が一致するため、text のままでも比較できる。
DO $$
DECLARE
  bad_count INTEGER;
BEGIN
  SELECT count(*) INTO bad_count
  FROM public."campaigns"
  WHERE "startDate" > "endDate"
     OR "startDate" !~ '^\d{4}-\d{2}-\d{2}$'
     OR "endDate" !~ '^\d{4}-\d{2}-\d{2}$';

  IF bad_count > 0 THEN
    RAISE EXCEPTION 'campaigns has % row(s) with an invalid or reversed period', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM public."promo_applications"
  WHERE "visitStartDate" > "visitEndDate"
     OR "visitStartDate" !~ '^\d{4}-\d{2}-\d{2}$'
     OR "visitEndDate" !~ '^\d{4}-\d{2}-\d{2}$';

  IF bad_count > 0 THEN
    RAISE EXCEPTION 'promo_applications has % row(s) with an invalid or reversed visit period', bad_count;
  END IF;
END
$$;

ALTER TABLE public."campaigns"
DROP CONSTRAINT IF EXISTS "campaigns_date_order";
ALTER TABLE public."campaigns"
ADD CONSTRAINT "campaigns_date_order"
CHECK (
  "startDate" ~ '^\d{4}-\d{2}-\d{2}$'
  AND "endDate" ~ '^\d{4}-\d{2}-\d{2}$'
  AND "startDate" <= "endDate"
);

ALTER TABLE public."promo_applications"
DROP CONSTRAINT IF EXISTS "promo_applications_visit_period";
ALTER TABLE public."promo_applications"
ADD CONSTRAINT "promo_applications_visit_period"
CHECK (
  "visitStartDate" ~ '^\d{4}-\d{2}-\d{2}$'
  AND "visitEndDate" ~ '^\d{4}-\d{2}-\d{2}$'
  AND "visitStartDate" <= "visitEndDate"
);

COMMIT;
