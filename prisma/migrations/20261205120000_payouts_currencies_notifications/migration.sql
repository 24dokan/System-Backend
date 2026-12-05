-- Default currency for people and sellers, a named variation, the currency of a payout, the list of currencies and seller notifications.
ALTER TABLE "User" ADD COLUMN "defaultCurrency" TEXT;
ALTER TABLE "Seller" ADD COLUMN "defaultCurrency" TEXT;
ALTER TABLE "Sku" ADD COLUMN "name" TEXT;
ALTER TABLE "Settlement" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'MYR';

CREATE TABLE "Currency" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "decimals" INTEGER NOT NULL DEFAULT 2,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Currency_pkey" PRIMARY KEY ("code")
);

INSERT INTO "Currency" ("code", "name", "symbol", "decimals") VALUES
  ('MYR', 'Malaysian ringgit', 'RM', 2),
  ('SGD', 'Singapore dollar', 'S$', 2),
  ('USD', 'US dollar', '$', 2),
  ('IDR', 'Indonesian rupiah', 'Rp', 0),
  ('THB', 'Thai baht', '฿', 2),
  ('CNY', 'Chinese yuan', '¥', 2);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Notification_sellerId_readAt_createdAt_idx" ON "Notification"("sellerId", "readAt", "createdAt");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
