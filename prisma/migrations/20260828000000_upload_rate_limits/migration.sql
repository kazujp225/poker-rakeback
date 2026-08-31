CREATE TABLE "upload_rate_limits" (
  "keyHash" CHAR(64) NOT NULL,
  "scope" VARCHAR(8) NOT NULL,
  "windowStartedAt" TIMESTAMP(3) NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "upload_rate_limits_pkey" PRIMARY KEY ("keyHash"),
  CONSTRAINT "upload_rate_limits_scope_check"
    CHECK ("scope" IN ('actor', 'ip')),
  CONSTRAINT "upload_rate_limits_attemptCount_check"
    CHECK ("attemptCount" >= 0)
);

CREATE INDEX "upload_rate_limits_expiresAt_idx"
ON "upload_rate_limits"("expiresAt");

-- Upload limits are enforced only by the server database role.
ALTER TABLE "upload_rate_limits" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "upload_rate_limits" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE "upload_rate_limits" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE "upload_rate_limits" FROM authenticated';
  END IF;
END
$$;
