-- ログイン前トップページを「海外ポーカーのニュースサイト」にするための追加。
-- ニュース/特集は既存の content_items を kind=news|feature で流用し、
-- 分類用に category を追加する。大会情報は項目が固有のため専用テーブルにする。

-- ニュース/特集の分類
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "category" TEXT;

-- 一覧は kind + 公開状態 + 公開日降順で引くため専用の索引を張る
CREATE INDEX IF NOT EXISTS "content_items_kind_status_displayStart_idx"
ON "content_items"("kind", "status", "displayStart" DESC);

-- CreateTable: ニュースカテゴリー（管理者が追加・改名できる）
CREATE TABLE IF NOT EXISTS "news_categories" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "news_categories_key_key" ON "news_categories"("key");
CREATE INDEX IF NOT EXISTS "news_categories_status_sortOrder_idx" ON "news_categories"("status", "sortOrder");

-- 仕様書のカテゴリーを初期投入
INSERT INTO "news_categories" ("id", "key", "label", "sortOrder", "status", "updatedAt")
VALUES
  ('ncat_overseas_event', 'overseas_event', '海外大会',         1, 'active', CURRENT_TIMESTAMP),
  ('ncat_jp_player',      'jp_player',      '日本人プレイヤー', 2, 'active', CURRENT_TIMESTAMP),
  ('ncat_philippines',    'philippines',    'フィリピン',       3, 'active', CURRENT_TIMESTAMP),
  ('ncat_taiwan',         'taiwan',         '台湾',             4, 'active', CURRENT_TIMESTAMP),
  ('ncat_korea',          'korea',          '韓国',             5, 'active', CURRENT_TIMESTAMP),
  ('ncat_poker_room',     'poker_room',     'ポーカールーム',   6, 'active', CURRENT_TIMESTAMP),
  ('ncat_poker_banana',   'poker_banana',   'Poker Banana',     7, 'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- CreateTable: 海外大会（閲覧専用）
CREATE TABLE IF NOT EXISTS "tournaments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "countryName" TEXT NOT NULL,
    "cityName" TEXT,
    "venueName" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "mainEventBuyIn" TEXT,
    "guaranteeText" TEXT,
    "imageUrl" TEXT,
    "detailUrl" TEXT,
    "summary" TEXT,
    "body" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "tournaments_status_startDate_idx" ON "tournaments"("status", "startDate");

-- 他テーブルと同様、ブラウザ向けData APIからは触れないようにする
ALTER TABLE "news_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tournaments" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "news_categories" FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE "tournaments" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "news_categories" FROM anon;
    REVOKE ALL PRIVILEGES ON TABLE "tournaments" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "news_categories" FROM authenticated;
    REVOKE ALL PRIVILEGES ON TABLE "tournaments" FROM authenticated;
  END IF;
END
$$;

-- ヘッダーの「海外ポーカーガイド」は特集記事をこのカテゴリーで絞って表示する
INSERT INTO "news_categories" ("id", "key", "label", "sortOrder", "status", "updatedAt")
VALUES ('ncat_guide', 'guide', '海外ポーカーガイド', 8, 'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- 新トップページのセクションを表示枠マスタに追加する。
-- 「注目ニュース」に割り当てた記事をトップの大きい枠へ固定できるようにする。
INSERT INTO "content_sections" ("id", "key", "label", "eyebrow", "sortOrder", "isSystem", "status", "updatedAt")
VALUES
  ('csec_featured_news',  'featured_news',  '注目ニュース',        'FEATURED NEWS',    -3, true, 'active', CURRENT_TIMESTAMP),
  ('csec_latest_news',    'latest_news',    '最新ニュース',        'LATEST NEWS',      -2, true, 'active', CURRENT_TIMESTAMP),
  ('csec_features_guides','features_guides','特集・ガイド',        'FEATURES & GUIDES', -1, true, 'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
