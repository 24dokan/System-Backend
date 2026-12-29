import { Module } from '@nestjs/common';
import { ApprovalModule } from '../approval/approval.module';
import { CurrencyModule } from '../currency/currency.module';
import { OptionsModule } from '../options/options.module';
import { PackagesModule } from '../packages/packages.module';
import { ImportExportController } from './import-export.controller';
import { ImportExportService } from './import-export.service';

@Module({ imports: [PackagesModule, OptionsModule, CurrencyModule, ApprovalModule], controllers: [ImportExportController], providers: [ImportExportService], exports: [ImportExportService] })
export class ImportExportModule {}
