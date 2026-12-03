import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { CustomerArea, Public } from '../common/roles.decorator';
import { CartService } from './cart.service';
import { CatalogService } from './catalog.service';
import { CheckoutService } from './checkout.service';
import { CustomerAuthService } from './customer-auth.service';
import { AddressDto, ChangePasswordDto, CheckoutDto, FiltersQuery, LoginDto, OrdersQuery, ProductsQuery, QuoteDto, RefreshDto, RegisterDto, SetItemDto, UpdateMeDto } from './dto/storefront.dto';
import { PageRenderService } from './page-render.service';
import { PricingService } from './pricing.service';

type Shopper = { id: string };
const uuid = () => new ParseUUIDPipe();

/** Pages anyone can see: no login needed. */
@Controller('store')
export class StorefrontController {
  constructor(private catalog: CatalogService, private pricing: PricingService, private auth: CustomerAuthService, private pages: PageRenderService) {}

  @Public() @Get('home') home() { return this.catalog.home(); }
  /** A page built in the admin (the home page is "home"). Only published pages. */
  @Public() @Get('pages/:slug') page(@Param('slug') slug: string) { return this.pages.page(slug); }
  @Public() @Get('campaigns') campaigns() { return this.catalog.campaigns(); }
  @Public() @Get('campaigns/:id') campaign(@Param('id', uuid()) id: string) { return this.catalog.campaign(id); }
  @Public() @Get('sellers') stores() { return this.catalog.stores(); }
  @Public() @Get('categories') categories() { return this.catalog.categoryTree(); }
  @Public() @Get('products') products(@Query() q: ProductsQuery) { return this.catalog.products(q); }
  @Public() @Get('products/:idOrSlug') product(@Param('idOrSlug') id: string) { return this.catalog.product(id); }
  @Public() @Get('filters') filters(@Query() q: FiltersQuery) { return this.catalog.shopFilters(q); }
  @Public() @Get('sellers/:slug') seller(@Param('slug') slug: string) { return this.catalog.seller(slug); }
  @Public() @Get('media/:id/url') picture(@Param('id', uuid()) id: string) { return this.catalog.pictureUrl(id); }
  @Public() @Post('banners/:id/click') @HttpCode(204) click(@Param('id', uuid()) id: string) { return this.catalog.bannerClick(id); }
  /** Prices a basket kept in the browser (a guest who has not logged in). */
  @Public() @Post('cart/quote') @HttpCode(200) quote(@Body() dto: QuoteDto) { return this.pricing.quote(dto.items); }

  @Public() @Post('auth/register') register(@Body() dto: RegisterDto, @Ip() ip: string) { return this.auth.register(dto, ip); }
  @Public() @Post('auth/login') @HttpCode(200) login(@Body() dto: LoginDto, @Ip() ip: string) { return this.auth.login(dto, ip); }
  @Public() @Post('auth/refresh') @HttpCode(200) refresh(@Body() dto: RefreshDto) { return this.auth.refresh(dto.refreshToken); }
}

/** Routes for a logged-in shopper. Only shopper tokens are accepted here. */
@CustomerArea()
@Controller('store')
export class ShopperController {
  constructor(private auth: CustomerAuthService, private cart: CartService, private checkout: CheckoutService) {}

  @Get('me') me(@CurrentUser() u: Shopper) { return this.auth.me(u.id); }
  @Patch('me') update(@CurrentUser() u: Shopper, @Body() dto: UpdateMeDto) { return this.auth.update(u.id, dto); }
  @Post('me/password') @HttpCode(204) password(@CurrentUser() u: Shopper, @Body() dto: ChangePasswordDto) { return this.auth.changePassword(u.id, dto); }

  @Post('addresses') addAddress(@CurrentUser() u: Shopper, @Body() dto: AddressDto) { return this.auth.addAddress(u.id, dto); }
  @Put('addresses/:id') updateAddress(@CurrentUser() u: Shopper, @Param('id', uuid()) id: string, @Body() dto: AddressDto) { return this.auth.updateAddress(u.id, id, dto); }
  @Delete('addresses/:id') @HttpCode(204) deleteAddress(@CurrentUser() u: Shopper, @Param('id', uuid()) id: string) { return this.auth.deleteAddress(u.id, id); }

  @Get('cart') getCart(@CurrentUser() u: Shopper) { return this.cart.get(u.id); }
  @Put('cart/items') setItem(@CurrentUser() u: Shopper, @Body() dto: SetItemDto) { return this.cart.setItem(u.id, dto.skuId, dto.qty); }
  @Post('cart/merge') @HttpCode(200) merge(@CurrentUser() u: Shopper, @Body() dto: QuoteDto) { return this.cart.merge(u.id, dto.items); }

  @Post('checkout') place(@CurrentUser() u: Shopper, @Body() dto: CheckoutDto) { return this.checkout.checkout(u.id, dto); }
  @Get('orders') orders(@CurrentUser() u: Shopper, @Query() q: OrdersQuery) { return this.checkout.list(u.id, q.page); }
  @Get('orders/:number') order(@CurrentUser() u: Shopper, @Param('number', ParseIntPipe) n: number) { return this.checkout.get(u.id, n); }
  @Post('orders/:number/cancel') @HttpCode(200) cancel(@CurrentUser() u: Shopper, @Param('number', ParseIntPipe) n: number) { return this.checkout.cancel(u.id, n); }
}
