BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- 本番適用済みの news migration は checksum を変更せず、追加seedをforward適用する。
INSERT INTO "news_categories" ("id", "key", "label", "sortOrder", "status", "updatedAt")
VALUES ('ncat_guide', 'guide', '海外ポーカーガイド', 8, 'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "content_sections" ("id", "key", "label", "eyebrow", "sortOrder", "isSystem", "status", "updatedAt")
VALUES
  ('csec_featured_news',  'featured_news',  '注目ニュース',         'FEATURED NEWS',     -3, true, 'active', CURRENT_TIMESTAMP),
  ('csec_latest_news',    'latest_news',    '最新ニュース',         'LATEST NEWS',       -2, true, 'active', CURRENT_TIMESTAMP),
  ('csec_features_guides','features_guides','特集・ガイド',         'FEATURES & GUIDES', -1, true, 'active', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

COMMIT;
