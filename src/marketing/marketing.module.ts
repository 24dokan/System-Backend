import { Module } from '@nestjs/common';
import { BannersService } from './banners.service';
import { CampaignsService } from './campaigns.service';
import { FiltersService } from './filters.service';
import { MarketingController } from './marketing.controller';
import { NewslettersService } from './newsletters.service';

@Module({ controllers: [MarketingController], providers: [BannersService, FiltersService, NewslettersService, CampaignsService], exports: [FiltersService] })
export class MarketingModule {}
