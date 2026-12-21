import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';

export class RejectDto {
  @IsString() @MinLength(3) @MaxLength(1000) reason: string;
}

class SkuChangeDto {
  @IsUUID() skuId: string;
  @IsOptional() @IsInt() @Min(0) priceMinor?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** A new name for the variation. An empty string goes back to the option values. */
  @IsOptional() @IsString() @MaxLength(80) name?: string;
}

/** What a seller may change on an approved product. Options and SKU structure are not revisable (stock depends on them). */
export class CreateRevisionDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => SkuChangeDto) skus?: SkuChangeDto[];
}

export class QueueQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

/** Ids picked in the review queue. At least one of the two lists must have something in it. */
export class BulkRejectDto {
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true }) productIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true }) revisionIds?: string[];
  @IsString() @MinLength(3) @MaxLength(1000) reason: string;
}
export class BulkApproveDto {
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true }) productIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true }) revisionIds?: string[];
}
