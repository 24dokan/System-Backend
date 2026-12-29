import { BadRequestException, Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ShopifyService } from './shopify.service';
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

@Controller('shopify')
export class ShopifyController {
  constructor(private svc: ShopifyService) {}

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
