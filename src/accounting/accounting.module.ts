import { Module } from '@nestjs/common';
import { CurrencyModule } from '../currency/currency.module';
import { AccountingController } from './accounting.controller';
import { AccountingService } from './accounting.service';

@Module({ imports: [CurrencyModule], controllers: [AccountingController], providers: [AccountingService] })
export class AccountingModule {}
