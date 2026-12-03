import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { IsSafeLink, IsStrongPassword } from '../../common/validators';

export class RegisterDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsEmail() email: string;
  @IsStrongPassword() password: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() marketingOptIn?: boolean;
}
export class LoginDto { @IsEmail() email: string; @IsString() @MaxLength(200) password: string; }
/** The browser sends the token in a cookie it cannot read, so this field is optional. */
export class RefreshDto { @IsOptional() @IsString() @MaxLength(4000) refreshToken?: string; }
export class UpdateMeDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() marketingOptIn?: boolean;
}
export class ChangePasswordDto {
  @IsString() @MaxLength(200) current: string;
  @IsStrongPassword('__none__') password: string;
}
export class AddressDto {
  @IsString() @MinLength(2) @MaxLength(120) recipient: string;
  @IsString() @MinLength(6) @MaxLength(40) phone: string;
  @IsString() @MinLength(3) @MaxLength(150) line1: string;
  @IsOptional() @IsString() @MaxLength(150) line2?: string;
  @IsString() @MinLength(2) @MaxLength(80) city: string;
  @IsString() @MinLength(2) @MaxLength(60) state: string;
  @Matches(/^\d{5}$/, { message: 'Postcode must be 5 digits' }) postcode: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class ProductsQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @IsString() @MaxLength(60) sellerSlug?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000) minPriceMinor?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000) maxPriceMinor?: number;
  @IsOptional() @IsIn(['1']) inStock?: string;
  @IsOptional() @IsIn(['1']) onSale?: string;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc', 'name']) sort?: string;
  /** JSON list of chosen filter values: [{"kind":"FEATURE","featureId":"…","value":"Cotton"},{"kind":"OPTION","name":"Colour","value":"Red"}] */
  @IsOptional() @IsString() @MaxLength(2000) filters?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(48) pageSize?: number;
}
export class FiltersQuery { @IsOptional() @IsUUID() categoryId?: string; }

export class CartLineDto {
  @IsUUID() skuId: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1000) qty: number;
}
export class QuoteDto { @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CartLineDto) items: CartLineDto[]; }
export class SetItemDto { @IsUUID() skuId: string; @Type(() => Number) @IsInt() @Min(0) @Max(1000) qty: number; }

export class CheckoutDto {
  @IsUUID() addressId: string;
  @IsIn(['COD', 'BANK_TRANSFER']) paymentMethod: 'COD' | 'BANK_TRANSFER';
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsString() @MaxLength(40) affiliateCode?: string;
}
export class OrdersQuery { @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number; }
