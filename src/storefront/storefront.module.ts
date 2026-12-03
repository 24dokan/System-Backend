import { Module } from '@nestjs/common';
import { MarketingModule } from '../marketing/marketing.module';
import { MediaModule } from '../media/media.module';
import { OrdersModule } from '../orders/orders.module';
import { CartService } from './cart.service';
import { CatalogService } from './catalog.service';
import { CheckoutService } from './checkout.service';
import { CustomerAuthService } from './customer-auth.service';
import { PageRenderService } from './page-render.service';
import { PricingService } from './pricing.service';
import { ShopperController, StorefrontController } from './storefront.controller';

@Module({
  imports: [MarketingModule, MediaModule, OrdersModule],
  controllers: [StorefrontController, ShopperController],
  exports: [CatalogService, PageRenderService],
  providers: [CatalogService, PageRenderService, PricingService, CustomerAuthService, CartService, CheckoutService],
})
export class StorefrontModule {}
