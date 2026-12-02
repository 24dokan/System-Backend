import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Permission } from '../common/roles.decorator';
import { AffiliatesService } from './affiliates.service';
import { AffiliateDto, AffiliateQuery, PayReferralDto, ReferralDto, ReferralQuery, UpdateAffiliateDto } from './dto/affiliates.dto';

@Controller()
export class AffiliatesController {
  constructor(private affiliates: AffiliatesService) {}

  @Permission('affiliates.view') @Get('affiliates') list(@Query() q: AffiliateQuery) { return this.affiliates.list(q); }
  @Permission('affiliates.manage') @Post('affiliates') create(@Body() dto: AffiliateDto) { return this.affiliates.create(dto); }
  @Permission('affiliates.view') @Get('affiliate-referrals') referrals(@Query() q: ReferralQuery) { return this.affiliates.referrals(q); }
  @Permission('affiliates.view') @Get('affiliates/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.affiliates.get(id); }
  @Permission('affiliates.manage') @Patch('affiliates/:id') update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAffiliateDto) { return this.affiliates.update(id, dto); }
  @Permission('affiliates.manage') @Post('affiliates/:id/referrals') addReferral(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReferralDto) { return this.affiliates.addReferral(id, dto); }
  @Permission('affiliates.manage') @Post('affiliate-referrals/:id/approve') @HttpCode(200) approve(@Param('id', ParseUUIDPipe) id: string) { return this.affiliates.approve(id); }
  @Permission('affiliates.manage') @Post('affiliate-referrals/:id/reject') @HttpCode(200) reject(@Param('id', ParseUUIDPipe) id: string) { return this.affiliates.reject(id); }
  @Permission('affiliates.manage') @Post('affiliate-referrals/:id/pay') @HttpCode(200) pay(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayReferralDto) { return this.affiliates.pay(id, dto); }
}
