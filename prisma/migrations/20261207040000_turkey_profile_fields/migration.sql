-- The marketplace now serves Turkey. These two answers are about the country the marketplace
-- operates in, so they are named for that rather than for one country. Renaming keeps the answers
-- sellers have already given.
ALTER TABLE "SellerProfile" RENAME COLUMN "malaysianOwned" TO "localOwned";
ALTER TABLE "SellerProfile" RENAME COLUMN "stockedInMalaysia" TO "stockedLocally";

-- When the list of shopping systems does not have theirs, sellers type it in.
ALTER TABLE "SellerProfile" ADD COLUMN "cartSystemOther" TEXT;
