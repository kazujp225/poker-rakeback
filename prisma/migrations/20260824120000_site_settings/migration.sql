-- 管理者が編集する運用設定（トップページのカテゴリ名、公式LINE導線など）を
-- キー・バリューで保持する。値の形は src/lib/actions/site-settings.ts が正。

-- CreateTable
CREATE TABLE IF NOT EXISTS "site_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key")
);

-- 他テーブルと同じく Supabase の Data API からは触れないようにする。
-- 読み書きは認証済み Server Action + Prisma からのみ。
ALTER TABLE "site_settings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "site_settings" FROM PUBLIC;

DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
        'site_settings',
        role_name
      );
    END IF;
  END LOOP;
END
$$;
