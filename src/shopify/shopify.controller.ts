import { BadRequestException, Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { Delete, Get, Put } from '@nestjs/common';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { ShopifyService } from './shopify.service';
import { ShopifyStockService } from './shopify-stock.service';
import { MAX_PRODUCTS_PER_RUN } from './shopify.rules';

class PreviewDto {
  @IsOptional() @IsString() @MaxLength(200) url?: string;
}

class ImportDto extends PreviewDto {
  @IsUUID() categoryId!: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value)) @Matches(/^[A-Z]{3}$/) currency!: string;
  /** Sent as a JSON list because the same form can carry a file. */
  @IsOptional() @Transform(({ value }) => { try { return typeof value === 'string' ? JSON.parse(value) : value; } catch { return undefined; } })
  @IsArray() @ArrayMaxSize(MAX_PRODUCTS_PER_RUN) @IsString({ each: true }) handles?: string[];
}

class ConnectionDto {
  @IsString() @MaxLength(200) shop!: string;
  /** Only sent when the seller pastes a new token. */
  @IsOptional() @IsString() @MaxLength(200) token?: string;
  @IsInt() @Min(0) @Max(100000) buffer!: number;
  @IsBoolean() takeOver!: boolean;
  @IsBoolean() enabled!: boolean;
}

@Controller('shopify')
export class ShopifyController {
  constructor(private svc: ShopifyService, private stock: ShopifyStockService) {}

  @Roles('SELLER') @Get('connection')
  connection(@CurrentUser() u: AuthUser) { return this.stock.status(u.sellerId!); }

  @Roles('SELLER') @Put('connection')
  saveConnection(@CurrentUser() u: AuthUser, @Body() dto: ConnectionDto) { return this.stock.save(u.sellerId!, dto); }

  @Roles('SELLER') @Delete('connection')
  disconnect(@CurrentUser() u: AuthUser) { return this.stock.disconnect(u.sellerId!); }

  @Roles('SELLER') @Post('connection/sync')
  syncNow(@CurrentUser() u: AuthUser) { return this.stock.sync(u.sellerId!); }


  @Roles('SELLER') @Post('preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  preview(@CurrentUser() u: AuthUser, @Body() dto: PreviewDto, @UploadedFile() file?: Express.Multer.File) {
    if (!u.sellerId) throw new BadRequestException('Only sellers can import products');
    return this.svc.preview(u, { url: dto.url, file: file?.buffer });
  }

  @Roles('SELLER') @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  import(@CurrentUser() u: AuthUser, @Body() dto: ImportDto, @UploadedFile() file?: Express.Multer.File) {
    return this.svc.import(u, { url: dto.url, file: file?.buffer }, { categoryId: dto.categoryId, currency: dto.currency, handles: dto.handles });
  }
}
