-- W-10: ホットパスの索引。
-- 索引名は Prisma の命名規約（<table>_<col>_idx）に合わせる。
-- 独自名にすると prisma migrate diff がドリフトとして検出する。
-- 本番は direct connection (5432) から CONCURRENTLY で流すため、
-- このマイグレーションはトランザクションを開かない（Prisma は
-- ファイル単位で暗黙トランザクションを張らない）。
CREATE INDEX CONCURRENTLY IF NOT EXISTS "point_ledger_entries_playerId_expiresAt_idx"
ON public."point_ledger_entries" ("playerId", "expiresAt")
WHERE "pointsDelta" > 0;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "point_ledger_entries_relatedSessionId_idx"
ON public."point_ledger_entries" ("relatedSessionId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "point_ledger_entries_relatedRuleId_idx"
ON public."point_ledger_entries" ("relatedRuleId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "point_ledger_entries_relatedExchangeId_idx"
ON public."point_ledger_entries" ("relatedExchangeId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "session_events_eventType_createdAt_idx"
ON public."session_events" ("eventType", "createdAt" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "players_createdAt_idx"
ON public."players" ("createdAt" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "players_status_lastActiveAt_idx"
ON public."players" ("status", "lastActiveAt" DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS "content_items_targetRoomIds_idx"
ON public."content_items" USING GIN ("targetRoomIds");
