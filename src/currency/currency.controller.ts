import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Permission, Public, Roles } from '../common/roles.decorator';
import { CreateCurrencyDto, DefaultCurrencyDto, SetRateDto, UpdateCurrencyDto } from './dto/currency.dto';
import { CurrencyService } from './currency.service';

@Controller('currencies')
export class CurrencyController {
  constructor(private currencies: CurrencyService) {}

  @Roles('ADMIN') @Get() list() { return this.currencies.list(); }
  /** Everything a price can be shown in. Public: shoppers switch currency as well. */
  @Public() @Get('active') active() { return this.currencies.active(); }
  /** The signed-in person's own default. */
  @Roles('ADMIN', 'SELLER') @Get('me/default') async mine(@CurrentUser() u: AuthUser) { return { currency: await this.currencies.defaultFor(u) }; }
  @Roles('ADMIN', 'SELLER') @Put('me/default') setMine(@CurrentUser() u: AuthUser, @Body() dto: DefaultCurrencyDto) { return this.currencies.setDefault(u, dto.currency); }

  @Permission('currency.manage') @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateCurrencyDto) { return this.currencies.create(u, dto); }
  @Roles('ADMIN') @Get(':code/rates') history(@Param('code') code: string) { return this.currencies.history(code); }
  @Permission('currency.manage') @Patch(':code') update(@Param('code') code: string, @Body() dto: UpdateCurrencyDto) { return this.currencies.update(code, dto); }
  @Permission('currency.manage') @Put(':code/rate')
  setRate(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() dto: SetRateDto) { return this.currencies.setRate(u, code, dto.rateToBase, dto.note); }
}
