BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- M-23: 決済取消の追記専用監査イベント。
CREATE TABLE IF NOT EXISTS public."payment_void_audit_events" (
  "id" TEXT NOT NULL,
  "purchaseId" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "roomId" TEXT NOT NULL,
  "pointsUsed" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "requestedBy" TEXT NOT NULL,
  "requestedRole" TEXT NOT NULL,
  "approvedBy" TEXT,
  "approvedRole" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3),
  "outcome" TEXT NOT NULL,

  CONSTRAINT "payment_void_audit_events_pkey" PRIMARY KEY ("id")
);

-- 同一決済に対する二重取消を一意制約でも封じる。
CREATE UNIQUE INDEX IF NOT EXISTS "payment_void_audit_events_purchaseId_outcome_key"
ON public."payment_void_audit_events"("purchaseId", "outcome");

CREATE INDEX IF NOT EXISTS "payment_void_audit_events_purchaseId_idx"
ON public."payment_void_audit_events"("purchaseId");

CREATE INDEX IF NOT EXISTS "payment_void_audit_events_requestedAt_idx"
ON public."payment_void_audit_events"("requestedAt" DESC);

ALTER TABLE public."payment_void_audit_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."payment_void_audit_events" FROM PUBLIC;

DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I',
        'payment_void_audit_events',
        role_name
      );
    END IF;
  END LOOP;
END
$$;

-- 監査イベントは追記専用。
CREATE OR REPLACE FUNCTION public.reject_payment_void_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payment_void_audit_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS payment_void_audit_events_append_only
  ON public."payment_void_audit_events";
CREATE TRIGGER payment_void_audit_events_append_only
BEFORE UPDATE OR DELETE ON public."payment_void_audit_events"
FOR EACH ROW EXECUTE FUNCTION public.reject_payment_void_audit_mutation();

COMMIT;
