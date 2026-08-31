BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 交換申請の却下で失効済みポイントを復活させないため、
-- 申請時点の有効期限をスナップショットとして保持する。
ALTER TABLE public."point_exchange_requests"
ADD COLUMN IF NOT EXISTS "pointsExpireAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "point_exchange_requests_status_requestedAt_idx"
ON public."point_exchange_requests"("status", "requestedAt" DESC);

DROP INDEX IF EXISTS "point_exchange_requests_status_idx";

COMMIT;
