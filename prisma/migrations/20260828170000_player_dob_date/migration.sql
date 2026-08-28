BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- dateOfBirth を String(NOT NULL, サインアップ時は空文字) から
-- date(NULL許容) へ移行し、18歳以上の CHECK を張る。
ALTER TABLE public."players" ALTER COLUMN "dateOfBirth" DROP NOT NULL;

-- 正規表現を通っても 2024-02-30 のように date へ変換できない値がある。
CREATE OR REPLACE FUNCTION pg_temp.safe_date(value TEXT)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN btrim(value)::date;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

UPDATE public."players"
SET "dateOfBirth" = NULL
WHERE pg_temp.safe_date("dateOfBirth") IS NULL;

ALTER TABLE public."players"
ALTER COLUMN "dateOfBirth" TYPE date
USING pg_temp.safe_date("dateOfBirth");

-- NOT VALID 制約でも既存の未成年行を後から更新できなくなるため、先に停止する。
DO $$
DECLARE
  minor_count INTEGER;
BEGIN
  SELECT count(*) INTO minor_count
  FROM public."players"
  WHERE "dateOfBirth" IS NOT NULL
    AND "dateOfBirth" > CURRENT_DATE - INTERVAL '18 years';

  IF minor_count > 0 THEN
    RAISE EXCEPTION 'players has % row(s) under 18; resolve them before adding the constraint', minor_count;
  END IF;
END
$$;

ALTER TABLE public."players"
DROP CONSTRAINT IF EXISTS "players_dob_adult";

ALTER TABLE public."players"
ADD CONSTRAINT "players_dob_adult"
CHECK ("dateOfBirth" IS NULL OR "dateOfBirth" <= CURRENT_DATE - INTERVAL '18 years')
NOT VALID;

COMMIT;
