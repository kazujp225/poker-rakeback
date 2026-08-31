BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 認証側は小文字化して照合するため、大文字混じりで作成されたアカウントは
-- 永久にログインできない。既存行を正規化する。
-- 正規化で衝突する行があれば、この移行を中止して手作業で統合する。
DO $$
DECLARE
  conflict_count INTEGER;
BEGIN
  FOR conflict_count IN
    SELECT count(*) FROM (
      SELECT lower(btrim(email)) AS normalized
      FROM public."players" GROUP BY 1 HAVING count(*) > 1
      UNION ALL
      SELECT lower(btrim(email)) FROM public."admins" GROUP BY 1 HAVING count(*) > 1
      UNION ALL
      SELECT lower(btrim(email)) FROM public."shop_staffs" GROUP BY 1 HAVING count(*) > 1
    ) AS conflicts
  LOOP
    IF conflict_count > 0 THEN
      RAISE EXCEPTION 'email normalization would collide on % row group(s); resolve duplicates first', conflict_count;
    END IF;
  END LOOP;
END
$$;

UPDATE public."players"
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

UPDATE public."admins"
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

UPDATE public."shop_staffs"
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

COMMIT;
