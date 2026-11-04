-- 稼働×特典の1行だけをレポートから外す。確定ポイントは台帳の打消しで戻し、行は残す。
-- 終了済みでテーブルが空の稼働は、最後に着席した履歴からテーブルと席を戻す。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TABLE public."session_promo_exclusions" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "promoApplicationId" TEXT NOT NULL,
    "excludedByAdminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "session_promo_exclusions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "session_promo_exclusions_sessionId_promoApplicationId_key"
ON public."session_promo_exclusions" ("sessionId", "promoApplicationId");
CREATE INDEX "session_promo_exclusions_sessionId_idx"
ON public."session_promo_exclusions" ("sessionId");

ALTER TABLE public."session_promo_exclusions"
ADD CONSTRAINT "session_promo_exclusions_sessionId_fkey"
FOREIGN KEY ("sessionId") REFERENCES public."sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE public."session_promo_exclusions"
ADD CONSTRAINT "session_promo_exclusions_promoApplicationId_fkey"
FOREIGN KEY ("promoApplicationId") REFERENCES public."promo_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public."session_promo_exclusions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."session_promo_exclusions" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."session_promo_exclusions" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."session_promo_exclusions" FROM authenticated;
  END IF;
END $$;

UPDATE public."sessions" AS session
SET
  "currentTableId" = picked."tableId",
  "currentSeatNo" = picked."seatNo"
FROM (
  SELECT DISTINCT ON (event."sessionId")
    event."sessionId",
    event."tableId",
    event."seatNo"
  FROM public."session_events" AS event
  WHERE event."tableId" IS NOT NULL
  ORDER BY event."sessionId", event."occurredAt" DESC, event."createdAt" DESC, event.id DESC
) AS picked
WHERE session.id = picked."sessionId"
  AND session."currentTableId" IS NULL
  AND EXISTS (
    SELECT 1 FROM public."poker_tables" AS poker_table WHERE poker_table.id = picked."tableId"
  );

COMMIT;
