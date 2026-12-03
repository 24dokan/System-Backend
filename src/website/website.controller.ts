import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { Permission } from '../common/roles.decorator';
import { CatalogService } from '../storefront/catalog.service';
import { BlockDto, LayoutDto, PageDto, ReorderDto, UpdateBlockDto, UpdatePageDto, UpdateWidgetDto, WidgetDto } from './dto/website.dto';
import { BLOCK_DOCS, STORE_API, WIDGET_DOCS } from './devkit';
import { WebsiteService } from './website.service';

const uuid = () => new ParseUUIDPipe();

/** Admin side of the website builder. Everything is under /api/website. */
@Controller('website')
export class WebsiteController {
  constructor(private site: WebsiteService, private catalog: CatalogService) {}

  @Permission('website.view') @Get('pages') pages() { return this.site.pages(); }
  @Permission('website.view') @Get('pages/:id') page(@Param('id', uuid()) id: string) { return this.site.page(id); }
  @Permission('website.view') @Get('pages/:id/preview') preview(@Param('id', uuid()) id: string) { return this.site.preview(id); }
  @Permission('website.manage') @Post('pages') createPage(@Body() dto: PageDto) { return this.site.createPage(dto); }
  @Permission('website.manage') @Patch('pages/:id') updatePage(@Param('id', uuid()) id: string, @Body() dto: UpdatePageDto) { return this.site.updatePage(id, dto); }
  @Permission('website.manage') @Delete('pages/:id') @HttpCode(204) deletePage(@Param('id', uuid()) id: string) { return this.site.deletePage(id); }

  @Permission('website.manage') @Post('pages/:id/blocks') addBlock(@Param('id', uuid()) id: string, @Body() dto: BlockDto) { return this.site.addBlock(id, dto); }
  @Permission('website.manage') @Put('pages/:id/order') order(@Param('id', uuid()) id: string, @Body() dto: ReorderDto) { return this.site.reorder(id, dto.ids); }
  @Permission('website.manage') @Patch('blocks/:id') updateBlock(@Param('id', uuid()) id: string, @Body() dto: UpdateBlockDto) { return this.site.updateBlock(id, dto); }
  @Permission('website.manage') @Delete('blocks/:id') @HttpCode(204) deleteBlock(@Param('id', uuid()) id: string) { return this.site.deleteBlock(id); }

  /** The page layout as JSON, for developers to read, copy between environments, or edit by hand. */
  @Permission('website.view') @Get('pages/:id/layout') layout(@Param('id', uuid()) id: string) { return this.site.exportLayout(id); }
  @Permission('website.code') @Put('pages/:id/layout') importLayout(@Param('id', uuid()) id: string, @Body() dto: LayoutDto) { return this.site.importLayout(id, dto); }

  @Permission('website.view') @Get('widgets') widgets() { return this.site.widgets(); }
  @Permission('website.view') @Get('widgets/:id') widget(@Param('id', uuid()) id: string) { return this.site.widget(id); }
  @Permission('website.code') @Post('widgets') createWidget(@Body() dto: WidgetDto) { return this.site.createWidget(dto); }
  @Permission('website.code') @Patch('widgets/:id') updateWidget(@Param('id', uuid()) id: string, @Body() dto: UpdateWidgetDto) { return this.site.updateWidget(id, dto); }
  @Permission('website.code') @Delete('widgets/:id') @HttpCode(204) deleteWidget(@Param('id', uuid()) id: string) { return this.site.deleteWidget(id); }

  /** Campaigns as the shop shows them, including ones that are not running, so staff can check them. */
  @Permission('website.view') @Get('preview/campaigns') campaigns() { return this.catalog.campaigns(true); }
  @Permission('website.view') @Get('preview/campaigns/:id') campaign(@Param('id', uuid()) id: string) { return this.catalog.campaign(id, true); }

  @Permission('website.view') @Get('devkit') devkit() { return { storeApi: STORE_API, blocks: BLOCK_DOCS, widgets: WIDGET_DOCS, swagger: '/docs' }; }
}
