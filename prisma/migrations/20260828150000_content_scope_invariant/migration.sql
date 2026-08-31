BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- W-40: (targetAllRooms=false, targetRoomIds=[]) は「対象店舗なし」で、
-- 一覧には出るのに加点されない矛盾状態だった。既存行を全店舗対象へ正規化し、
-- 以後この組み合わせを作れないようにする。
-- 既存の (false, []) は「一覧には出るが加点されない」矛盾状態。
-- 全店舗対象へ寄せると公開範囲が広がるため、既定では失敗させて棚卸しを促す。
-- 意図的に全店舗へ寄せる場合のみ CONTENT_SCOPE_WIDEN=1 相当の判断を人が行い、
-- 下の UPDATE を手動で実行してから本マイグレーションを流すこと。
--   UPDATE content_items SET "targetAllRooms" = true
--   WHERE "targetAllRooms" = false AND cardinality("targetRoomIds") = 0;
DO $$
DECLARE
  invalid_count INTEGER;
BEGIN
  SELECT count(*) INTO invalid_count
  FROM public."content_items"
  WHERE "targetAllRooms" = false
    AND cardinality(COALESCE("targetRoomIds", ARRAY[]::text[])) = 0;

  IF invalid_count > 0 THEN
    RAISE EXCEPTION
      'content_items has % row(s) with (targetAllRooms=false, targetRoomIds=[]); decide scope manually first',
      invalid_count;
  END IF;
END
$$;

ALTER TABLE public."content_items"
DROP CONSTRAINT IF EXISTS "content_items_target_scope_check";

ALTER TABLE public."content_items"
ADD CONSTRAINT "content_items_target_scope_check"
-- 空配列では array_length が NULL になり CHECK を素通りするため cardinality を使う。
CHECK ("targetAllRooms" OR cardinality("targetRoomIds") >= 1);

COMMIT;
