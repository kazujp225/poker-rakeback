-- プレイヤーホーム/LPの表示枠（セクション）マスタ。
-- 名称を管理者が編集でき、枠の追加・削除もできるようにする。
-- ContentItem.placement は本テーブルの key を参照する（外部キーは張らない：
-- 枠を消してもコンテンツを失わず「その他」へ寄せる運用のため）。

-- CreateTable
CREATE TABLE "content_sections" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "eyebrow" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "content_sections_key_key" ON "content_sections"("key");

-- CreateIndex
CREATE INDEX "content_sections_status_sortOrder_idx"
ON "content_sections"("status", "sortOrder");

-- 既存の組み込み枠を初期投入する。isSystem=true は削除不可（名称・並びは変更可）。
INSERT INTO "content_sections" ("id", "key", "label", "eyebrow", "sortOrder", "isSystem", "status", "updatedAt")
VALUES
  ('csec_top_hero', 'top_hero', '最上部（ヒーロー）', 'KEY VISUAL', 0, true,  'active', CURRENT_TIMESTAMP),
  ('csec_sponsor',  'sponsor',  'スポンサー広告枠',   'AD SPACE',   1, false, 'active', CURRENT_TIMESTAMP),
  ('csec_topics',   'topics',   'トピックス',         'TOPICS',     2, false, 'active', CURRENT_TIMESTAMP),
  ('csec_event',    'event',    'イベント',           'EVENT',      3, false, 'active', CURRENT_TIMESTAMP),
  ('csec_other',    'other',    'その他',             'MORE',       4, true,  'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- 他テーブルと同様、ブラウザ向けData APIからは触れないようにする（管理はサーバー経由のみ）。
ALTER TABLE "content_sections" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "content_sections" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "content_sections" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "content_sections" FROM authenticated;
  END IF;
END
$$;
