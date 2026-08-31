BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- W-18: 旧一意制約を落とす前に、新しい部分ユニークが有効であることを確認する。
-- CONCURRENTLY を含む DROP と同じファイルには置けない
-- （DROP INDEX CONCURRENTLY はトランザクション内で実行できないため）。
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = 'rate_options_room_active_label' AND i.indisvalid
  ) THEN
    RAISE EXCEPTION 'rate_options_room_active_label is missing or invalid; rebuild it before dropping the legacy unique index';
  END IF;
END
$$;

COMMIT;
