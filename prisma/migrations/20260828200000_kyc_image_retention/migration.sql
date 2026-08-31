BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- W-44②: 審査が確定した本人確認画像は保持しない。
-- キー列を NULL 許容にして、確定処理で Storage 削除とあわせて NULL にする。
ALTER TABLE public."kyc_verifications"
ALTER COLUMN "passportImageKey" DROP NOT NULL;

COMMIT;
