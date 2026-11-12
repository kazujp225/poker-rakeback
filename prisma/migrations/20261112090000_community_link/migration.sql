-- コミュニティサイト連携。
-- 1. 会員番号（PB-000123）を全会員に採番する。既存会員は登録順に振る。
-- 2. コミュニティ会員との紐づけ、紐づけ用の確認コード、連携APIの利用回数を持つ表を追加する。
-- players への列追加と外部キー追加は players の書き込みと短時間競合するため、待ち時間を区切る。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE SEQUENCE "player_member_number_seq" AS BIGINT START WITH 1 INCREMENT BY 1;

ALTER TABLE "players" ADD COLUMN "memberNumber" TEXT;

UPDATE "players" AS player
SET "memberNumber" = 'PB-' || lpad(numbered."position"::text, 6, '0')
FROM (
  SELECT "id", row_number() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS "position"
  FROM "players"
) AS numbered
WHERE player."id" = numbered."id";

-- 既存会員が0人でも setval が失敗しないよう、振った分だけ進める。
SELECT setval('"player_member_number_seq"', count(*)) FROM "players" HAVING count(*) > 0;

ALTER TABLE "players"
  ALTER COLUMN "memberNumber" SET DEFAULT ('PB-' || lpad(nextval('"player_member_number_seq"')::text, 6, '0')),
  ALTER COLUMN "memberNumber" SET NOT NULL,
  ADD CONSTRAINT "players_memberNumber_format_check" CHECK ("memberNumber" ~ '^PB-[0-9]{6,}$');

ALTER SEQUENCE "player_member_number_seq" OWNED BY "players"."memberNumber";

CREATE UNIQUE INDEX "players_memberNumber_key" ON "players"("memberNumber");

CREATE TABLE "community_links" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "communityUserId" VARCHAR(128) NOT NULL,
    "activePlayerId" TEXT,
    "activeCommunityUserId" VARCHAR(128),
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unlinkedAt" TIMESTAMP(3),
    "unlinkedBy" VARCHAR(16),

    CONSTRAINT "community_links_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "community_links_unlinkedBy_check" CHECK ("unlinkedBy" IS NULL OR "unlinkedBy" IN ('player', 'community')),
    -- 紐づけ中は active* が両方そろい、解除後は両方 NULL になる。片方だけの状態を作らない。
    -- NULL との比較は CHECK を素通りするため、IS NOT NULL を明示する。
    CONSTRAINT "community_links_active_state_check" CHECK (
      CASE
        WHEN "unlinkedAt" IS NULL THEN
          "activePlayerId" IS NOT NULL AND "activePlayerId" = "playerId"
          AND "activeCommunityUserId" IS NOT NULL AND "activeCommunityUserId" = "communityUserId"
          AND "unlinkedBy" IS NULL
        ELSE
          "activePlayerId" IS NULL AND "activeCommunityUserId" IS NULL AND "unlinkedBy" IS NOT NULL
      END
    )
);

CREATE UNIQUE INDEX "community_links_activePlayerId_key" ON "community_links"("activePlayerId");
CREATE UNIQUE INDEX "community_links_activeCommunityUserId_key" ON "community_links"("activeCommunityUserId");
CREATE INDEX "community_links_playerId_linkedAt_idx" ON "community_links"("playerId", "linkedAt" DESC);
CREATE INDEX "community_links_communityUserId_linkedAt_idx" ON "community_links"("communityUserId", "linkedAt" DESC);

ALTER TABLE "community_links" ADD CONSTRAINT "community_links_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "community_link_codes" (
    "playerId" TEXT NOT NULL,
    "codeHash" CHAR(64),
    "expiresAt" TIMESTAMP(3),
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "issueCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_link_codes_pkey" PRIMARY KEY ("playerId"),
    CONSTRAINT "community_link_codes_issueCount_check" CHECK ("issueCount" >= 0),
    CONSTRAINT "community_link_codes_code_state_check" CHECK (("codeHash" IS NULL) = ("expiresAt" IS NULL))
);

CREATE UNIQUE INDEX "community_link_codes_codeHash_key" ON "community_link_codes"("codeHash");

ALTER TABLE "community_link_codes" ADD CONSTRAINT "community_link_codes_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "community_api_rate_limits" (
    "keyHash" CHAR(64) NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_api_rate_limits_pkey" PRIMARY KEY ("keyHash"),
    CONSTRAINT "community_api_rate_limits_requestCount_check" CHECK ("requestCount" >= 0)
);

ALTER TABLE "community_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "community_link_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "community_api_rate_limits" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "community_links" FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE "community_link_codes" FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE "community_api_rate_limits" FROM PUBLIC;
REVOKE ALL PRIVILEGES ON SEQUENCE "player_member_number_seq" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "community_links" FROM anon;
    REVOKE ALL PRIVILEGES ON TABLE "community_link_codes" FROM anon;
    REVOKE ALL PRIVILEGES ON TABLE "community_api_rate_limits" FROM anon;
    REVOKE ALL PRIVILEGES ON SEQUENCE "player_member_number_seq" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "community_links" FROM authenticated;
    REVOKE ALL PRIVILEGES ON TABLE "community_link_codes" FROM authenticated;
    REVOKE ALL PRIVILEGES ON TABLE "community_api_rate_limits" FROM authenticated;
    REVOKE ALL PRIVILEGES ON SEQUENCE "player_member_number_seq" FROM authenticated;
  END IF;
  -- アプリ接続ロールを分離済み（ADR 0002）の環境では、会員登録時の採番に USAGE が要る。
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT USAGE, SELECT ON SEQUENCE "player_member_number_seq" TO app_user;
  END IF;
END $$;

COMMIT;
