-- Preserve the existing default rate while enabling multiple rates per table.
CREATE TABLE "_TableRates" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TableRates_AB_pkey" PRIMARY KEY ("A","B")
);

CREATE INDEX "_TableRates_B_index" ON "_TableRates"("B");

ALTER TABLE "_TableRates" ADD CONSTRAINT "_TableRates_A_fkey" FOREIGN KEY ("A") REFERENCES "poker_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "_TableRates" ADD CONSTRAINT "_TableRates_B_fkey" FOREIGN KEY ("B") REFERENCES "rate_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "_TableRates" ("A", "B")
SELECT "id", "rateOptionId"
FROM "poker_tables"
WHERE "rateOptionId" IS NOT NULL
ON CONFLICT DO NOTHING;
