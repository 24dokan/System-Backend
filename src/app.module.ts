import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { IdentityModule } from './identity/identity.module';
import { SellersModule } from './sellers/sellers.module';
import { PackagesModule } from './packages/packages.module';
import { ProductsModule } from './products/products.module';
import { MediaModule } from './media/media.module';
import { ApprovalModule } from './approval/approval.module';
import { ImportExportModule } from './import-export/import-export.module';
import { ShopifyModule } from './shopify/shopify.module';
import { CatalogModule } from './catalog/catalog.module';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';
import { PermissionsModule } from './permissions/permissions.module';
import { PermissionsGuard } from './permissions/permissions.guard';
import { StaffModule } from './staff/staff.module';
import { OptionsModule } from './options/options.module';
import { InventoryModule } from './inventory/inventory.module';
import { OrdersModule } from './orders/orders.module';
import { SeoModule } from './seo/seo.module';
import { PromotionsModule } from './promotions/promotions.module';
import { CurrencyModule } from './currency/currency.module';
import { TranslationsModule } from './translations/translations.module';
import { AccountingModule } from './accounting/accounting.module';
import { DiscrepanciesModule } from './discrepancies/discrepancies.module';
import { TeamModule } from './team/team.module';
import { CustomersModule } from './customers/customers.module';
import { MarketingModule } from './marketing/marketing.module';
import { AffiliatesModule } from './affiliates/affiliates.module';
import { StorefrontModule } from './storefront/storefront.module';
import { WebsiteModule } from './website/website.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MailModule } from './mail/mail.module';
import { SellerAccessGuard } from './team/seller-access.guard';
import { TwoFactorPolicyGuard } from './identity/two-factor-policy.guard';
import { AuditInterceptor } from './audit/audit.interceptor';
import { ThrottleGuard } from './common/throttle';
import { CommonModule } from './common/common.module';
import { ActingAsGuard } from './common/acting-as.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    PrismaModule,
    PermissionsModule,
    HealthModule,
    IdentityModule,
    SellersModule,
    CatalogModule,
    PackagesModule,
    ProductsModule,
    MediaModule,
    ApprovalModule,
    ImportExportModule,
    ShopifyModule,
    StaffModule,
    OptionsModule,
    InventoryModule,
    OrdersModule,
    SeoModule,
    PromotionsModule,
    CurrencyModule,
    TranslationsModule,
    AccountingModule,
    DiscrepanciesModule,
    TeamModule, CustomersModule, MarketingModule, AffiliatesModule, StorefrontModule, WebsiteModule, AuditModule, NotificationsModule, MailModule,
  ],
  providers: [
    // Order matters: authenticate first, then check roles, then check permissions, then count the request.
    // Counting last means the limit is keyed on the person once we know who they are, not only their address.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // An administrator working inside a seller's portal becomes that seller for the request, before roles are checked.
    { provide: APP_GUARD, useClass: ActingAsGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // A seller's team logins only reach what the owner ticked.
    { provide: APP_GUARD, useClass: SellerAccessGuard },
    // When two-step login is compulsory for a role, people who have not set it up can only reach sign-in and security.
    { provide: APP_GUARD, useClass: TwoFactorPolicyGuard },
    { provide: APP_GUARD, useClass: ThrottleGuard },
    // Records every request that changes something.
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
