import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { AdminPermission, Permission, Roles } from '../common/roles.decorator';
import { AccountingService } from './accounting.service';
import { BalancesQuery, CancelSettlementDto, CommissionQuery, CreateSettlementDto, IncomeQuery, LifecycleQuery, PayDto, PreviewQuery, SettlementQuery } from './dto/accounting.dto';

@Controller()
export class AccountingController {
  constructor(private accounting: AccountingService) {}

  // ----- admin -----
  @Permission('accounting.view') @Get('accounting/income') income(@Query() q: IncomeQuery) { return this.accounting.income(q); }
  @Permission('accounting.view') @Get('accounting/balances') balances(@Query() q: BalancesQuery) { return this.accounting.balances(q); }
  /** Vendors with the amount in each payout stage (holding, coming soon, due, late, in a payout, paid). */
  @Permission('accounting.view') @Get('accounting/vendors') vendors(@Query() q: BalancesQuery) { return this.accounting.vendors(q); }
  @Permission('accounting.view') @Get('accounting/preview') preview(@Query() q: PreviewQuery) { return this.accounting.preview(q); }
  @Permission('accounting.manage') @Post('settlements') create(@CurrentUser() u: AuthUser, @Body() dto: CreateSettlementDto) { return this.accounting.create(u, dto); }
  @Permission('accounting.view') @Get('settlements.csv')
  async csv(@CurrentUser() u: AuthUser, @Query() q: SettlementQuery, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="seller-payouts.csv"');
    res.send(await this.accounting.csv(u, q));
  }
  @Permission('accounting.manage') @Post('settlements/:id/pay') @HttpCode(200)
  pay(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayDto) { return this.accounting.markPaid(u, id, dto); }
  @Permission('accounting.manage') @Post('settlements/:id/cancel') @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelSettlementDto) { return this.accounting.cancel(u, id, dto); }

  // ----- admin and sellers (a seller only ever sees their own) -----
  @Roles('ADMIN', 'SELLER') @AdminPermission('accounting.view') @Get('settlements') list(@CurrentUser() u: AuthUser, @Query() q: SettlementQuery) { return this.accounting.list(u, q); }
  @Roles('ADMIN', 'SELLER') @AdminPermission('accounting.view') @Get('settlements/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.accounting.get(u, id); }
  @Roles('ADMIN', 'SELLER') @AdminPermission('accounting.view') @Get('commission/orders') orders(@CurrentUser() u: AuthUser, @Query() q: CommissionQuery) { return this.accounting.orders(u, q); }

  /** Orders by payout stage. Admin may pass sellerId for one vendor; a seller always sees their own. */
  @Roles('ADMIN', 'SELLER') @AdminPermission('accounting.view') @Get('accounting/lifecycle') lifecycle(@CurrentUser() u: AuthUser, @Query() q: LifecycleQuery) { return this.accounting.lifecycle(u, q); }

  // ----- sellers -----
  @Roles('SELLER') @Get('accounting/mine') mine(@CurrentUser() u: AuthUser) { return this.accounting.mine(u); }
}
