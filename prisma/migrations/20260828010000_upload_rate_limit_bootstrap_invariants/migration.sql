BEGIN;

-- Prisma db push cannot express these CHECK constraints. Recreate them with
-- stable names so both migrate deploy and the empty-database bootstrap path
-- finish with the same catalog.
ALTER TABLE public."upload_rate_limits"
  DROP CONSTRAINT IF EXISTS "upload_rate_limits_scope_check";
ALTER TABLE public."upload_rate_limits"
  ADD CONSTRAINT "upload_rate_limits_scope_check"
  CHECK ("scope" IN ('actor', 'ip'));

ALTER TABLE public."upload_rate_limits"
  DROP CONSTRAINT IF EXISTS "upload_rate_limits_attemptCount_check";
ALTER TABLE public."upload_rate_limits"
  ADD CONSTRAINT "upload_rate_limits_attemptCount_check"
  CHECK ("attemptCount" >= 0);

ALTER TABLE public."upload_rate_limits" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."upload_rate_limits" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public."upload_rate_limits" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public."upload_rate_limits" FROM authenticated';
  END IF;
END
$$;

COMMIT;
