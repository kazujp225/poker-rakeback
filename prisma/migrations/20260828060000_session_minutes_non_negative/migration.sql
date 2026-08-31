BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 稼働分数は負になり得ない。アプリ側のクランプに加えてDBでも不変条件を固定する。
-- 既存の負値は0へ寄せてから制約を張る（台帳の再計算は I-09 の是正行で行う）。
UPDATE public."sessions"
SET "totalPlayMinutes" = 0
WHERE "totalPlayMinutes" < 0;

UPDATE public."sessions"
SET "totalBreakMinutes" = 0
WHERE "totalBreakMinutes" < 0;

ALTER TABLE public."sessions"
DROP CONSTRAINT IF EXISTS "sessions_total_minutes_non_negative";

ALTER TABLE public."sessions"
ADD CONSTRAINT "sessions_total_minutes_non_negative"
CHECK (
  ("totalPlayMinutes" IS NULL OR "totalPlayMinutes" >= 0)
  AND ("totalBreakMinutes" IS NULL OR "totalBreakMinutes" >= 0)
);

-- 終了済みセッションは開始時刻より前に終われない。
ALTER TABLE public."sessions"
DROP CONSTRAINT IF EXISTS "sessions_ended_after_started";

ALTER TABLE public."sessions"
ADD CONSTRAINT "sessions_ended_after_started"
CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt")
NOT VALID;

COMMIT;
