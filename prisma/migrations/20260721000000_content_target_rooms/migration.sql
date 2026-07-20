-- Existing content remains available to every room. Administrators can narrow
-- new and existing promotions to one or more room IDs from the content editor.
ALTER TABLE "content_items"
ADD COLUMN IF NOT EXISTS "targetAllRooms" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "targetRoomIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
