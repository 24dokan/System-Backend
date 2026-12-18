import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Permission } from '../common/roles.decorator';
import { BannersService } from './banners.service';
import { MediaService } from '../media/media.service';
import { CampaignsService } from './campaigns.service';
import { BannerDto, BannerQuery, BookingDto, BookingQuery, BookingStatusUpdateDto, CampaignDto, CampaignProductsDto, CampaignQuery, FilterDto, NewsletterDto, SubscriberDto, SubscriberQuery, UpdateBannerDto, UpdateCampaignDto, UpdateFilterDto, UpdateNewsletterDto } from './dto/marketing.dto';
import { FiltersService } from './filters.service';
import { NewslettersService } from './newsletters.service';

const uuid = () => new ParseUUIDPipe();

@Controller()
export class MarketingController {
  constructor(private banners: BannersService, private filters: FiltersService, private news: NewslettersService, private campaigns: CampaignsService, private media: MediaService) {}

  // banners
  // Declared before banners/:id so that "media" is never read as a banner id.
  @Permission('marketing.manage') @Get('banners/media/:id/url')
  bannerPicture(@Param('id', uuid()) id: string) { return this.media.houseDownloadUrl(id); }

  @Permission('marketing.view') @Get('banners') bannerList(@Query() q: BannerQuery) { return this.banners.list(q); }
  @Permission('marketing.manage') @Post('banners') bannerCreate(@Body() dto: BannerDto) { return this.banners.create(dto); }
  @Permission('marketing.manage') @Patch('banners/:id') bannerUpdate(@Param('id', uuid()) id: string, @Body() dto: UpdateBannerDto) { return this.banners.update(id, dto); }
  @Permission('marketing.manage') @Delete('banners/:id') @HttpCode(204) bannerDelete(@Param('id', uuid()) id: string) { return this.banners.remove(id); }

  // filters
  @Permission('marketing.view') @Get('filters') filterList() { return this.filters.list(); }
  @Permission('marketing.manage') @Post('filters') filterCreate(@Body() dto: FilterDto) { return this.filters.create(dto); }
  @Permission('marketing.manage') @Patch('filters/:id') filterUpdate(@Param('id', uuid()) id: string, @Body() dto: UpdateFilterDto) { return this.filters.update(id, dto); }
  @Permission('marketing.manage') @Delete('filters/:id') @HttpCode(204) filterDelete(@Param('id', uuid()) id: string) { return this.filters.remove(id); }
  @Permission('marketing.view') @Get('filters/:id/values') filterValues(@Param('id', uuid()) id: string) { return this.filters.values(id); }

  // subscribers
  @Permission('marketing.view') @Get('subscribers') subscribers(@Query() q: SubscriberQuery) { return this.news.subscribers(q); }
  @Permission('marketing.manage') @Post('subscribers') addSubscriber(@Body() dto: SubscriberDto) { return this.news.addSubscriber(dto); }
  @Permission('marketing.manage') @Post('subscribers/sync-customers') @HttpCode(200) sync() { return this.news.syncCustomers(); }
  @Permission('marketing.manage') @Post('subscribers/:id/unsubscribe') @HttpCode(200) unsubscribe(@Param('id', uuid()) id: string) { return this.news.unsubscribe(id); }

  // newsletters
  @Permission('marketing.view') @Get('newsletters') newsletters() { return this.news.list(); }
  @Permission('marketing.view') @Get('newsletters/:id') newsletter(@Param('id', uuid()) id: string) { return this.news.get(id); }
  @Permission('marketing.view') @Get('newsletters/:id/audience') audience(@Param('id', uuid()) id: string) { return this.news.audienceSize(id); }
  @Permission('marketing.manage') @Post('newsletters') newsletterCreate(@CurrentUser() u: AuthUser, @Body() dto: NewsletterDto) { return this.news.create(u, dto); }
  @Permission('marketing.manage') @Patch('newsletters/:id') newsletterUpdate(@Param('id', uuid()) id: string, @Body() dto: UpdateNewsletterDto) { return this.news.update(id, dto); }
  @Permission('marketing.manage') @Delete('newsletters/:id') @HttpCode(204) newsletterDelete(@Param('id', uuid()) id: string) { return this.news.remove(id); }
  @Permission('marketing.manage') @Post('newsletters/:id/queue') @HttpCode(200) newsletterQueue(@Param('id', uuid()) id: string) { return this.news.queue(id); }

  // campaigns
  @Permission('marketing.view') @Get('campaigns') campaignList(@Query() q: CampaignQuery) { return this.campaigns.list(q); }
  @Permission('marketing.manage') @Post('campaigns') campaignCreate(@CurrentUser() u: AuthUser, @Body() dto: CampaignDto) { return this.campaigns.create(u, dto); }
  @Permission('marketing.manage') @Patch('campaigns/:id') campaignUpdate(@Param('id', uuid()) id: string, @Body() dto: UpdateCampaignDto) { return this.campaigns.update(id, dto); }
  @Permission('marketing.view') @Get('campaigns/:id/products') campaignProducts(@Param('id', uuid()) id: string) { return this.campaigns.products(id); }
  @Permission('marketing.manage') @Put('campaigns/:id/products') campaignSetProducts(@Param('id', uuid()) id: string, @Body() dto: CampaignProductsDto) { return this.campaigns.setProducts(id, dto.productIds); }
  @Permission('marketing.manage') @Delete('campaigns/:id') @HttpCode(204) campaignDelete(@Param('id', uuid()) id: string) { return this.campaigns.remove(id); }

  // ad bookings
  @Permission('marketing.view') @Get('ad-bookings') bookings(@Query() q: BookingQuery) { return this.campaigns.bookings(q); }
  @Permission('marketing.manage') @Post('ad-bookings') book(@Body() dto: BookingDto) { return this.campaigns.book(dto); }
  @Permission('marketing.manage') @Post('ad-bookings/:id/status') @HttpCode(200) bookingStatus(@Param('id', uuid()) id: string, @Body() dto: BookingStatusUpdateDto) { return this.campaigns.setBookingStatus(id, dto); }
}
