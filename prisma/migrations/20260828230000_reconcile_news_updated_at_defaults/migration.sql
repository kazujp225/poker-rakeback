BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Prismaの@updatedAtはアプリ側で値を設定するため、DB側の既定値を残さない。
ALTER TABLE "news_categories"
  ALTER COLUMN "updatedAt" DROP DEFAULT;

ALTER TABLE "tournaments"
  ALTER COLUMN "updatedAt" DROP DEFAULT;

COMMIT;
