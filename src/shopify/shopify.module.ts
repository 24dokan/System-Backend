import { Module } from '@nestjs/common';
import { ImportExportModule } from '../import-export/import-export.module';
import { MediaModule } from '../media/media.module';
import { ShopifyController } from './shopify.controller';
import { ShopifyService } from './shopify.service';

@Module({ imports: [ImportExportModule, MediaModule], controllers: [ShopifyController], providers: [ShopifyService] })
export class ShopifyModule {}
