BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Reconcile fields that were added to schema.prisma without a migration on this branch.
-- Core tables must already exist; only the already-current optional column is idempotent.
ALTER TABLE "content_sections"
  ALTER COLUMN "updatedAt" DROP DEFAULT;

ALTER TABLE "poker_rooms"
  ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;

COMMIT;
