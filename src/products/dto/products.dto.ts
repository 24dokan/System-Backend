import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { ProductStatus } from '@prisma/client';

export class CreateProductDto {
  /** Leave out to get the next free one (P0001, P0002, ...). */
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsString() @MinLength(2) @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsUUID() categoryId: string;
}

export class UpdateProductDto {
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

class OptionDto {
  @IsString() @MinLength(1) @MaxLength(50) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(50, { each: true }) values: string[];
}

export class SetOptionsDto {
  @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => OptionDto) options: OptionDto[];
}

export class GenerateSkusDto {
  /** Price for newly created SKUs, in minor units (sen). */
  @IsInt() @Min(0) priceMinor: number;
  @IsOptional() @IsString() @MaxLength(40) codePrefix?: string;
}

/** A variation the seller names themselves ("Starter kit", "Family pack"), for a product that has no options. */
export class AddSkuDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsInt() @Min(0) priceMinor: number;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) code?: string;
}

export class UpdateSkuDto {
  /** A name for this variation, for example "Starter kit". An empty string goes back to the option values ("M / Red"). */
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsOptional() @IsInt() @Min(0) priceMinor?: number;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) code?: string;
  @IsOptional() isActive?: boolean;
}

class FeatureValueDto {
  @IsUUID() featureId: string;
  @IsOptional() @IsString() @MaxLength(200) value?: string;
}

export class SetProductFeaturesDto {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => FeatureValueDto) features: FeatureValueDto[];
}

export class SetProductMediaDto {
  /** Ordered. The first item is the cover. */
  @IsArray() @ArrayMaxSize(30) @IsUUID('all', { each: true }) mediaIds: string[];
}

export class ListProductsQuery {
  @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
  @IsOptional() @IsUUID() sellerId?: string; // Admin only
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string; // product name, variation code or (admin) store name
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @Matches(/^[A-Za-z][A-Za-z0-9]{0,30}:(asc|desc)$/) sort?: string;
}

/** Names of pictures the seller is about to upload, so the page can say which ones will find a product. */
export class CheckPicturesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsString({ each: true }) @MaxLength(260, { each: true }) filenames: string[];
}

/** Pictures that were uploaded and confirmed; they are attached to products by the code in their file name. */
export class AssignPicturesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID(undefined, { each: true }) mediaIds: string[];
}
