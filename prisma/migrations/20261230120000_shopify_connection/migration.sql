-- A seller's Shopify store whose stock numbers are read on a schedule.
CREATE TABLE "ShopifyConnection" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "buffer" INTEGER NOT NULL DEFAULT 0,
    "takeOver" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastResult" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopifyConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShopifyConnection_sellerId_key" ON "ShopifyConnection"("sellerId");

ALTER TABLE "ShopifyConnection" ADD CONSTRAINT "ShopifyConnection_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
