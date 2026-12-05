import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class SetRateDto {
  /** How many ringgit one unit of the currency is worth. */
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 8 }) @Min(0.00000001) @Max(1_000_000) rateToBase: number;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class CreateCurrencyDto {
  /** Three capital letters, for example AUD. */
  @Matches(/^[A-Z]{3}$/, { message: 'Use a three-letter code in capitals, for example AUD' }) code: string;
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsString() @MinLength(1) @MaxLength(6) symbol: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3) decimals?: number;
  /** The first exchange rate. Needed for every currency except the base one. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 8 }) @Min(0.00000001) @Max(1_000_000) rateToBase?: number;
}

export class UpdateCurrencyDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) name?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(6) symbol?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class DefaultCurrencyDto {
  @Matches(/^[A-Z]{3}$/, { message: 'Choose a currency' }) currency: string;
}
