import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { BlockType, PageStatus } from '@prisma/client';

export class PageDto {
  @IsString() @MinLength(2) @MaxLength(120) title: string;
  @IsOptional() @IsString() @MaxLength(80) slug?: string;
  @IsOptional() @IsString() @MaxLength(70) metaTitle?: string;
  @IsOptional() @IsString() @MaxLength(200) metaDescription?: string;
}
export class UpdatePageDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(80) slug?: string;
  @IsOptional() @IsEnum(PageStatus) status?: PageStatus;
  @IsOptional() @IsString() @MaxLength(70) metaTitle?: string;
  @IsOptional() @IsString() @MaxLength(200) metaDescription?: string;
}

export class BlockDto {
  @IsEnum(BlockType) type: BlockType;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsObject() config: Record<string, unknown>;
}
export class UpdateBlockDto {
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
}
export class ReorderDto { @IsArray() @ArrayMaxSize(60) @IsUUID('all', { each: true }) ids: string[]; }

export class LayoutDto {
  @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => BlockDto) blocks: BlockDto[];
}

export class WidgetDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsOptional() @IsString() html?: string;
  @IsOptional() @IsString() css?: string;
  @IsOptional() @IsString() js?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(40) @Max(1600) heightPx?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateWidgetDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() html?: string;
  @IsOptional() @IsString() css?: string;
  @IsOptional() @IsString() js?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(40) @Max(1600) heightPx?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
