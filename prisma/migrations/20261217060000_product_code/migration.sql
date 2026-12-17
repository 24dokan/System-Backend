-- AlterTable: every product gets a code its seller can use in picture file names.
ALTER TABLE "Product" ADD COLUMN "code" TEXT;

-- Existing products are numbered P0001, P0002, ... per seller, oldest first.
UPDATE "Product" p
SET "code" = 'P' || lpad(n.rn::text, 4, '0')
FROM (
  SELECT id, row_number() OVER (PARTITION BY "sellerId" ORDER BY "createdAt", id) AS rn
  FROM "Product"
) n
WHERE p.id = n.id;

ALTER TABLE "Product" ALTER COLUMN "code" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Product_sellerId_code_key" ON "Product"("sellerId", "code");
