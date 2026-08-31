-- W-18: 欠落していた一意制約を部分ユニークインデックスで補う。
-- 重複が残っていると作成に失敗するため、事前に統合しておくこと:
--   SELECT "roomId","cardNumber",count(*) FROM player_cards GROUP BY 1,2 HAVING count(*)>1;
--   SELECT "playerId",count(*) FROM kyc_verifications WHERE status='pending' GROUP BY 1 HAVING count(*)>1;
--   SELECT "playerId","promotionId",count(*) FROM promo_applications
--     WHERE "adminStatus" IN ('pending','approved') GROUP BY 1,2 HAVING count(*)>1;
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "player_cards_roomId_cardNumber_key"
ON public."player_cards" ("roomId", "cardNumber");

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "one_pending_kyc_per_player"
ON public."kyc_verifications" ("playerId")
WHERE status = 'pending';

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "one_open_application_per_promotion"
ON public."promo_applications" ("playerId", "promotionId")
WHERE "adminStatus" IN ('pending', 'approved');

-- アーカイブ済み行まで含む従来の一意制約だと同じレート名を二度と使えない。
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "rate_options_room_active_label"
ON public."rate_options" ("roomId", label)
WHERE status = 'active';
