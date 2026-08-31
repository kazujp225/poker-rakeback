-- W-18: アーカイブ済み行まで含む旧一意制約を削除する。
-- DROP INDEX CONCURRENTLY はトランザクション内で実行できないため、
-- このファイルには他の文（DO ブロック等）を置かないこと。
-- 事前確認は 20260828114000_verify_rate_option_unique が行う。
DROP INDEX CONCURRENTLY IF EXISTS "rate_options_roomId_label_key";
