BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TABLE public."session_buyins" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "rateLabel" TEXT,
    "rateAmountMinor" INTEGER,
    "currencyCode" VARCHAR(3),
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedByAdminId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "session_buyins_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "session_buyins_status_check"
        CHECK ("status" IN ('pending', 'approved', 'rejected')),
    CONSTRAINT "session_buyins_sessionId_fkey"
        FOREIGN KEY ("sessionId") REFERENCES public."sessions"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "session_buyins_sessionId_idx"
    ON public."session_buyins"("sessionId");
CREATE INDEX "session_buyins_status_createdAt_idx"
    ON public."session_buyins"("status", "createdAt");

-- Prisma経由のサーバー操作に限定し、Supabaseの公開APIからの直接操作を防ぐ。
ALTER TABLE public."session_buyins" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."session_buyins" FROM PUBLIC;

DO $$
DECLARE
    role_name TEXT;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format(
                'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
                'session_buyins', role_name
            );
        END IF;
    END LOOP;
END
$$;

COMMIT;
