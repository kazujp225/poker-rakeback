BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 残高計算 (calculatePlayerBalance) のホットパス。
CREATE INDEX IF NOT EXISTS "point_ledger_entries_playerId_status_effectiveAt_idx"
ON public."point_ledger_entries"("playerId", "status", "effectiveAt");

-- プロモレポートの日付レンジ集計。
CREATE INDEX IF NOT EXISTS "sessions_status_startedAt_idx"
ON public."sessions"("status", "startedAt");

COMMIT;
