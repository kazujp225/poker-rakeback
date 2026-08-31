BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- W-17: 為替レートを倍精度浮動小数から numeric(18,8) へ。
ALTER TABLE public."exchange_rates"
ALTER COLUMN "pointsPerCurrencyUnit" TYPE NUMERIC(18, 8)
USING "pointsPerCurrencyUnit"::NUMERIC(18, 8);

ALTER TABLE public."point_ledger_entries"
ALTER COLUMN "appliedExchangeRate" TYPE NUMERIC(18, 8)
USING "appliedExchangeRate"::NUMERIC(18, 8);

COMMIT;
