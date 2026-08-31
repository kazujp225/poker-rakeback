BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 参照先だけが失われたallocationを削除せず、監査可能なarchived行で参照を復元する。
INSERT INTO public."content_items" (
  "id",
  "kind",
  "title",
  "summary",
  "placement",
  "status",
  "targetAllRooms",
  "targetRoomIds",
  "createdBy",
  "updatedAt"
)
SELECT DISTINCT
  allocation."promotionId",
  'promo',
  '参照復元済みプロモーション',
  '移行前に参照先が欠落していたポイント割当の保持用レコード',
  'inline',
  'archived',
  true,
  ARRAY[]::TEXT[],
  'migration:20260828189000',
  CURRENT_TIMESTAMP
FROM public."unapproved_point_allocations" AS allocation
LEFT JOIN public."content_items" AS content
  ON content."id" = allocation."promotionId"
WHERE content."id" IS NULL
ON CONFLICT ("id") DO NOTHING;

COMMIT;
