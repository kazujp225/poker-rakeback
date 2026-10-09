BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 会員限定特典・Banana Point利用規約への同意の記録。新しい表を足すだけで既存の表は変えない。
-- 何度流しても同じ結果になるよう IF NOT EXISTS を使う。
CREATE TABLE IF NOT EXISTS public."terms_consents" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "termsVersion" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "agreedItems" JSONB NOT NULL,
    "promotionId" TEXT,
    "promoApplicationId" TEXT,
    "pointPurchaseId" TEXT,
    "conditionsSnapshot" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "terms_consents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "terms_consents_playerId_termsVersion_idx"
    ON public."terms_consents"("playerId", "termsVersion");
CREATE INDEX IF NOT EXISTS "terms_consents_playerId_createdAt_idx"
    ON public."terms_consents"("playerId", "createdAt" DESC);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'terms_consents_playerId_fkey') THEN
        ALTER TABLE public."terms_consents"
            ADD CONSTRAINT "terms_consents_playerId_fkey" FOREIGN KEY ("playerId")
            REFERENCES public."players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 他テーブルと同様、ブラウザ向けData APIからは触れないようにする（読み書きはサーバー経由のみ）。
ALTER TABLE public."terms_consents" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public."terms_consents" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."terms_consents" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public."terms_consents" FROM authenticated;
  END IF;
END
$$;

COMMIT;
