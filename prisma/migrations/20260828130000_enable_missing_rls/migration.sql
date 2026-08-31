BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- W-50: lockdown マイグレーションを通っていないテーブルの RLS を有効化する。
-- ポリシーは作らず全拒否のまま（アプリは BYPASSRLS ロールで接続）。
ALTER TABLE public."favorite_promotions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."favorite_promotions" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class
    WHERE relname = '_TableRates' AND relnamespace = 'public'::regnamespace
  ) THEN
    EXECUTE 'ALTER TABLE public."_TableRates" ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public."_TableRates" FROM PUBLIC';
  END IF;
END
$$;

DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
        'favorite_promotions',
        role_name
      );
    END IF;
  END LOOP;
END
$$;

COMMIT;
