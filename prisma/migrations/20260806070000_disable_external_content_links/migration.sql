-- Content cards now always open their internal detail page.
-- Clear legacy external destinations so other consumers cannot keep using them.
UPDATE "content_items"
SET "linkUrl" = NULL
WHERE "linkUrl" IS NOT NULL;
