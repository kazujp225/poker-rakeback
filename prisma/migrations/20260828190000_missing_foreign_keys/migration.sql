BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- W-39: 欠落していた外部キー。孤児が残っていると追加に失敗するため、
-- 先に検出・修復しておくこと:
--   SELECT count(*) FROM unapproved_point_allocations u
--     LEFT JOIN content_items c ON c.id = u."promotionId" WHERE c.id IS NULL;
--   SELECT DISTINCT "countryId" FROM promo_applications
--     WHERE "countryId" NOT IN (SELECT id FROM countries);
--   SELECT DISTINCT "countryId" FROM player_availabilities
--     WHERE "countryId" NOT IN (SELECT id FROM countries);
CREATE INDEX IF NOT EXISTS "unapproved_point_allocations_promotionId_idx"
ON public."unapproved_point_allocations" ("promotionId");

ALTER TABLE public."unapproved_point_allocations"
DROP CONSTRAINT IF EXISTS "unapproved_point_allocations_promotionId_fkey";
ALTER TABLE public."unapproved_point_allocations"
ADD CONSTRAINT "unapproved_point_allocations_promotionId_fkey"
FOREIGN KEY ("promotionId") REFERENCES public."content_items"("id")
ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE public."promo_applications"
DROP CONSTRAINT IF EXISTS "promo_applications_countryId_fkey";
ALTER TABLE public."promo_applications"
ADD CONSTRAINT "promo_applications_countryId_fkey"
FOREIGN KEY ("countryId") REFERENCES public."countries"("id")
ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE public."player_availabilities"
DROP CONSTRAINT IF EXISTS "player_availabilities_countryId_fkey";
ALTER TABLE public."player_availabilities"
ADD CONSTRAINT "player_availabilities_countryId_fkey"
FOREIGN KEY ("countryId") REFERENCES public."countries"("id")
ON UPDATE CASCADE ON DELETE RESTRICT;

COMMIT;
