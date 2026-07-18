-- Prisma cannot represent these partial unique indexes in the schema. Keep
-- concurrent session starts and seat assignments safe at the database layer.
CREATE UNIQUE INDEX IF NOT EXISTS "one_active_session_per_player"
ON "sessions" ("playerId")
WHERE "status" IN ('active', 'on_break');

CREATE UNIQUE INDEX IF NOT EXISTS "one_player_per_seat"
ON "sessions" ("currentTableId", "currentSeatNo")
WHERE "status" IN ('active', 'on_break');
