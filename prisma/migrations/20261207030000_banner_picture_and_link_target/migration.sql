-- A banner now carries an uploaded picture, and its click goes to a store or a campaign
-- rather than to a typed address.
ALTER TABLE "Banner" ADD COLUMN "mediaId" TEXT;
ALTER TABLE "Banner" ADD COLUMN "linkSellerId" TEXT;
ALTER TABLE "Banner" ADD COLUMN "linkCampaignId" TEXT;

ALTER TABLE "Banner" ADD CONSTRAINT "Banner_mediaId_fkey"
  FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_linkSellerId_fkey"
  FOREIGN KEY ("linkSellerId") REFERENCES "Seller"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_linkCampaignId_fkey"
  FOREIGN KEY ("linkCampaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Banner_mediaId_idx" ON "Banner"("mediaId");
