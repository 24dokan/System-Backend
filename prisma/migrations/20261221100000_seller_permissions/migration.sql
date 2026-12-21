-- AlterTable
ALTER TABLE "User" ADD COLUMN "sellerPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Existing team logins keep the access they had before this setting existed: everything.
UPDATE "User" SET "sellerPermissions" = ARRAY['products.view','products.edit','orders.view','orders.edit','stock.view','stock.edit','promotions.view','promotions.edit','reports.view','earnings.view','profile.edit']::TEXT[] WHERE "role" = 'SELLER';
