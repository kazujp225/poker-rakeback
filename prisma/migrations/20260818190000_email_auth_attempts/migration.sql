CREATE TABLE "auth_email_attempts" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "screenName" TEXT,
  "passwordHash" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "auth_email_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "auth_email_attempts_email_purpose_createdAt_idx"
ON "auth_email_attempts"("email", "purpose", "createdAt" DESC);

CREATE INDEX "auth_email_attempts_expiresAt_idx"
ON "auth_email_attempts"("expiresAt");

-- 認証前のパスワードハッシュを含むため、ブラウザ向けData APIから完全に隔離する。
ALTER TABLE "auth_email_attempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "auth_email_attempts" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "auth_email_attempts" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "auth_email_attempts" FROM authenticated;
  END IF;
END
$$;
