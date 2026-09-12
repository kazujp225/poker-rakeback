-- 性能用インデックス。読取経路のみで、既存データは変更しない。
-- 管理画面のポイント一覧（status 絞り込み + createdAt 降順）
CREATE INDEX IF NOT EXISTS "point_ledger_entries_status_createdAt_idx" ON "point_ledger_entries"("status", "createdAt" DESC);

-- 購入履歴の status 絞り込み + 購入日時降順
CREATE INDEX IF NOT EXISTS "point_purchases_status_purchasedAt_idx" ON "point_purchases"("status", "purchasedAt" DESC);

-- 店舗ごとのセッション一覧（開始日時降順）
CREATE INDEX IF NOT EXISTS "sessions_roomId_startedAt_idx" ON "sessions"("roomId", "startedAt" DESC);
