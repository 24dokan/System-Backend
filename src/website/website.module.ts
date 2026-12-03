import { Module } from '@nestjs/common';
import { StorefrontModule } from '../storefront/storefront.module';
import { WebsiteController } from './website.controller';
import { WebsiteService } from './website.service';

@Module({ imports: [StorefrontModule], controllers: [WebsiteController], providers: [WebsiteService] })
export class WebsiteModule {}
