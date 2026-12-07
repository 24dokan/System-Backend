import {
  BadRequestException, Controller, Get, Header, Post, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Roles, AdminPermission } from '../common/roles.decorator';
import { CurrencyFileQuery } from './dto/import-export.dto';
import { ImportExportService } from './import-export.service';

@Controller('import-export')
export class ImportExportController {
  constructor(private svc: ImportExportService) {}

  @Roles('SELLER', 'ADMIN') @AdminPermission('products.view') @Get('template.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="products-template.csv"')
  template(@Query() q: CurrencyFileQuery) { return this.svc.template(q.currency, q.semicolons === true); }

  @Roles('SELLER') @Post('products')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@CurrentUser() u: AuthUser, @Query() q: CurrencyFileQuery, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach a CSV file in the "file" field');
    return this.svc.importProducts(u, file.buffer, q.currency);
  }

  @Roles('SELLER', 'ADMIN') @AdminPermission('products.view') @Get('products.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="products.csv"')
  export(@CurrentUser() u: AuthUser, @Query() q: CurrencyFileQuery) {
    return this.svc.exportProducts(u, q.sellerId, q.currency, q.semicolons === true);
  }
}
