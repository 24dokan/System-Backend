import { AffiliateStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PageQuery } from '../../common/paging';

export class AffiliateQuery extends PageQuery { @IsOptional() @IsEnum(AffiliateStatus) status?: AffiliateStatus; }
export class AffiliateDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsEmail() email: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(50) commissionPercent?: number;
  @IsOptional() @IsString() @MaxLength(300) payoutDetails?: string;
  @IsOptional() @IsEnum(AffiliateStatus) status?: AffiliateStatus;
}
export class UpdateAffiliateDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(50) commissionPercent?: number;
  @IsOptional() @IsString() @MaxLength(300) payoutDetails?: string;
  @IsOptional() @IsEnum(AffiliateStatus) status?: AffiliateStatus;
}
export class ReferralDto { @Type(() => Number) @IsInt() @Min(1) orderNumber: number; }
export class ReferralQuery extends PageQuery {
  @IsOptional() @IsUUID() affiliateId?: string;
  @IsOptional() @IsString() status?: string;
}
export class PayReferralDto { @IsString() @MinLength(3) @MaxLength(100) reference: string; }
