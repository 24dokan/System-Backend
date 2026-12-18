import { BannerPlacement, BookingStatus, CampaignChannel, CampaignStatus, FilterKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsHexColor, IsInt, IsISO8601, IsOptional, IsString, IsUUID, IsUrl, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsSafeLink } from '../../common/validators';
import { PageQuery } from '../../common/paging';


// ----- banners
export class BannerQuery { @IsOptional() @IsEnum(BannerPlacement) placement?: BannerPlacement; }
export class BannerDto {
  @IsString() @MinLength(2) @MaxLength(120) title: string;
  @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  /** Clicking the banner opens this store. Only one of the two targets may be set. */
  @IsOptional() @IsUUID() linkSellerId?: string | null;
  /** Clicking the banner opens this campaign. */
  @IsOptional() @IsUUID() linkCampaignId?: string | null;
  /** The uploaded picture, from /api/media. */
  @IsOptional() @IsUUID() mediaId?: string | null;
  @IsOptional() @IsString() @MaxLength(300) @IsSafeLink(300) linkUrl?: string | null;
  @IsOptional() @IsUrl({ protocols: ['https', 'http'], require_protocol: true }) imageUrl?: string;
  @IsOptional() @IsHexColor() colour?: string;
  @IsOptional() @IsEnum(BannerPlacement) placement?: BannerPlacement;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsISO8601() startsAt?: string | null;
  @IsOptional() @IsISO8601() endsAt?: string | null;
}
export class UpdateBannerDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  @IsOptional() @IsUUID() linkSellerId?: string | null;
  @IsOptional() @IsUUID() linkCampaignId?: string | null;
  @IsOptional() @IsUUID() mediaId?: string | null;
  @IsOptional() @IsString() @MaxLength(300) @IsSafeLink(300) linkUrl?: string | null;
  @IsOptional() @IsUrl({ protocols: ['https', 'http'], require_protocol: true }) imageUrl?: string | null;
  @IsOptional() @IsHexColor() colour?: string;
  @IsOptional() @IsEnum(BannerPlacement) placement?: BannerPlacement;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsISO8601() startsAt?: string | null;
  @IsOptional() @IsISO8601() endsAt?: string | null;
}

// ----- filters
export class FilterDto {
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsEnum(FilterKind) kind: FilterKind;
  @IsOptional() @IsUUID() featureId?: string;
  @IsOptional() @IsString() @MaxLength(60) optionName?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) position?: number;
}
export class UpdateFilterDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) name?: string;
  @IsOptional() @IsUUID() categoryId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) position?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

// ----- subscribers and newsletters
export class SubscriberQuery extends PageQuery { @IsOptional() @IsString() status?: string; }
export class SubscriberDto {
  @IsEmail() email: string;
  @IsOptional() @IsString() @MaxLength(120) name?: string;
}
export class NewsletterDto {
  @IsString() @MinLength(3) @MaxLength(150) subject: string;
  @IsString() @MinLength(3) @MaxLength(20000) body: string;
  @IsOptional() @IsUUID() groupId?: string | null;
}
export class UpdateNewsletterDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(150) subject?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(20000) body?: string;
  @IsOptional() @IsUUID() groupId?: string | null;
}

// ----- campaigns and bookings
export class CampaignQuery { @IsOptional() @IsEnum(CampaignStatus) status?: CampaignStatus; }
export class CampaignProductsDto {
  /** The products on the campaign page, in the order shoppers see them. An empty list clears the choice. */
  @IsArray() @ArrayMaxSize(200) @IsUUID(undefined, { each: true }) productIds: string[];
}
export class CampaignDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsOptional() @IsEnum(CampaignChannel) channel?: CampaignChannel;
  @IsOptional() @IsEnum(CampaignStatus) status?: CampaignStatus;
  @IsOptional() @IsISO8601() startsAt?: string;
  @IsOptional() @IsISO8601() endsAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000_00) budgetMinor?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000_00) spentMinor?: number;
  @IsOptional() @IsString() @MaxLength(200) goal?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsUUID() bannerId?: string;
}
export class UpdateCampaignDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsEnum(CampaignChannel) channel?: CampaignChannel;
  @IsOptional() @IsEnum(CampaignStatus) status?: CampaignStatus;
  @IsOptional() @IsISO8601() startsAt?: string | null;
  @IsOptional() @IsISO8601() endsAt?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000_00) budgetMinor?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000_00) spentMinor?: number;
  @IsOptional() @IsString() @MaxLength(200) goal?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsUUID() bannerId?: string | null;
}
export class BookingQuery { @IsOptional() @IsEnum(BookingStatus) status?: BookingStatus; @IsOptional() @IsEnum(BannerPlacement) placement?: BannerPlacement; }
export class BookingDto {
  @IsEnum(BannerPlacement) placement: BannerPlacement;
  @IsISO8601() startsAt: string;
  @IsISO8601() endsAt: string;
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @IsUUID() bannerId?: string;
  @IsOptional() @IsUUID() campaignId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000_00) priceMinor?: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
export class BookingStatusUpdateDto { @IsEnum(BookingStatus) status: BookingStatus; }
