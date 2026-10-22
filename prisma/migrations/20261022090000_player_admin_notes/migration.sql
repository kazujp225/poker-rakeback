-- 管理者がプレイヤーごとに書き込むメモ（1プレイヤー1件）。
-- 本人・店舗向けの players 取得に混ざらないよう別テーブルにする。
-- players への外部キー追加は players の書き込みと短時間競合するため、待ち時間を区切る。
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE "player_admin_notes" (
    "playerId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_admin_notes_pkey" PRIMARY KEY ("playerId"),
    CONSTRAINT "player_admin_notes_note_length_check" CHECK (char_length("note") <= 5000)
);

ALTER TABLE "player_admin_notes" ADD CONSTRAINT "player_admin_notes_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "player_admin_notes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "player_admin_notes" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "player_admin_notes" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "player_admin_notes" FROM authenticated;
  END IF;
END $$;

COMMIT;
