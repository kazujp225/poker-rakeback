BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- W-45: オンボーディングのアンケート回答を保存する列。
-- これまで保存先が無く、回答を捨てて success を返していた。
ALTER TABLE public."players"
ADD COLUMN IF NOT EXISTS "onboardingAnswers" JSONB;

COMMIT;
