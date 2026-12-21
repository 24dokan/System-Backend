-- Where a product's stock is kept (24Dokan warehouse, the seller, or both) and the seller's own count.
CREATE TYPE "StockLocation" AS ENUM ('PLATFORM', 'OWN', 'BOTH');
ALTER TABLE "Product" ADD COLUMN "stockLocation" "StockLocation" NOT NULL DEFAULT 'PLATFORM';
ALTER TABLE "Sku" ADD COLUMN "ownStock" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN "ownQty" INTEGER NOT NULL DEFAULT 0;
