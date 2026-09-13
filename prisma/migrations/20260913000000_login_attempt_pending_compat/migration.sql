BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public."login_attempts"
ADD COLUMN "pending" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
