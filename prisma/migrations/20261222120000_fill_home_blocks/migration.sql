-- Product blocks that still show 12 or fewer products now show 28, so the home page is filled
-- (28 divides evenly into 2, 4 and 7 columns). Blocks set to something larger are left alone.
UPDATE "SiteBlock"
SET "config" = jsonb_set("config"::jsonb, '{limit}', '28'::jsonb)
WHERE "type" = 'PRODUCTS' AND COALESCE(("config"->>'limit')::int, 0) <= 12;
