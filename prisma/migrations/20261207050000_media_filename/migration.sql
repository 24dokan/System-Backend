-- The file's own name, kept so a product CSV can say which pictures belong to which product.
ALTER TABLE "Media" ADD COLUMN "filename" TEXT;
CREATE INDEX "Media_sellerId_filename_idx" ON "Media"("sellerId", "filename");
