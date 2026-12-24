import { Body, Controller, Get, Patch, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { SellerStatus } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Roles, Permission } from '../common/roles.decorator';
import { UpdateBrandProfileDto } from '../catalog/dto/catalog.dto';
import { CreateVendorDto } from './dto/create-vendor.dto';
import { UpdateProfileDto } from './dto/profile.dto';
import { SuspendDto } from './dto/suspend.dto';
import { ProfileService } from './profile.service';
import { SellersService } from './sellers.service';

@Controller('sellers')
export class SellersController {
  constructor(private sellers: SellersService, private profiles: ProfileService) {}

  /** A seller reads its own profile. */
  @Roles('SELLER') @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.sellers.get(user.sellerId!);
  }

  /** A seller edits its own brand profile. */
  @Roles('SELLER') @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateBrandProfileDto) {
    return this.sellers.updateProfile(user.sellerId!, dto);
  }

  /** The seller's store profile (company, bank, e-invoicing). Open at any stage, so a new vendor can fill it in while waiting for approval. */
  @Roles('SELLER') @Get('me/profile')
  myProfile(@CurrentUser() user: AuthUser) {
    return this.profiles.getOwn(user.sellerId!);
  }

  @Roles('SELLER') @Put('me/profile')
  saveMyProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.profiles.updateOwn(user.sellerId!, dto);
  }

  /** Any staff member can pick a seller on a form. */
  @Roles('ADMIN') @Get('options')
  options() {
    return this.sellers.options();
  }

  @Permission('sellers.view') @Get(':id/profile')
  profileForStaff(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.profiles.getForStaff(user, id);
  }

  @Permission('sellers.view') @Get()
  list(@Query('status', new ParseEnumPipe(SellerStatus, { optional: true })) status?: SellerStatus) {
    return this.sellers.list(status);
  }

  /** Opens a vendor account without the shopper sign-up and email steps. The answer holds the temporary password, shown once. */
  @Permission('sellers.create') @Post()
  create(@Body() dto: CreateVendorDto) {
    return this.sellers.createVendor(dto);
  }

  @Permission('sellers.create') @Post(':id/new-password')
  newPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.resetOwnerPassword(id);
  }

  @Permission('sellers.approve') @Post(':id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.setStatus(id, 'APPROVED');
  }

  @Permission('sellers.suspend') @Post(':id/suspend')
  suspend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendDto) {
    return this.sellers.setStatus(id, 'SUSPENDED', dto.reason);
  }
}
