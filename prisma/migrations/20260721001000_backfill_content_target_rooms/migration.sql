-- Do not widen access to approved players' documents for legacy promotions.
-- Known seed promotions are backfilled from their original venue metadata;
-- other legacy promotions remain unconfigured (false + empty array) until an
-- administrator explicitly chooses all rooms or one or more rooms.
UPDATE "content_items"
SET "targetAllRooms" = false,
    "targetRoomIds" = ARRAY[]::TEXT[]
WHERE "kind" = 'promo';

UPDATE "content_items"
SET "targetAllRooms" = true,
    "targetRoomIds" = ARRAY[]::TEXT[]
WHERE "id" IN ('pr-promo-3', 'pr-promo-4');

UPDATE "content_items"
SET "targetAllRooms" = false,
    "targetRoomIds" = ARRAY['room-walkerhill']::TEXT[]
WHERE "id" = 'pr-promo-2'
  AND EXISTS (
    SELECT 1 FROM "poker_rooms" WHERE "id" = 'room-walkerhill'
  );
