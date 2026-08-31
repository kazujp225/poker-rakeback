BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public."login_attempts" (
  "id" TEXT NOT NULL,
  "email" VARCHAR(320) NOT NULL,
  "ip" VARCHAR(45),
  "success" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "login_attempts_email_createdAt_idx"
ON public."login_attempts"("email", "createdAt");

CREATE INDEX "login_attempts_ip_createdAt_idx"
ON public."login_attempts"("ip", "createdAt");

ALTER TABLE public."login_attempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."login_attempts" FROM PUBLIC;

DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
        'login_attempts',
        role_name
      );
    END IF;
  END LOOP;
END
$$;

COMMIT;
