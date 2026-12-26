import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PageRenderService } from '../storefront/page-render.service';
import { PrismaService } from '../prisma/prisma.service';
import { BlockDto, LayoutDto, PageDto, UpdateBlockDto, UpdatePageDto, UpdateWidgetDto, WidgetDto } from './dto/website.dto';
import { checkOrder, cleanConfig, cleanSlug, cleanWidgetCode, mainPage, MAIN_PAGES, MAX_BLOCKS_PER_PAGE, requiredParts, BlockKind } from './website.rules';

const bad = <T>(fn: () => T): T => { try { return fn(); } catch (e: any) { throw new BadRequestException(e.message); } };

@Injectable()
export class WebsiteService {
  constructor(private prisma: PrismaService, private render: PageRenderService) {}

  // ---------- pages ----------
  async pages() {
    for (const m of MAIN_PAGES) await this.render.ensureMain(m.slug);
    const rows = await this.prisma.sitePage.findMany({ include: { _count: { select: { blocks: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map(({ _count, ...p }) => ({ ...p, blockCount: _count.blocks, ...this.flags(p.slug) }));
  }

  async page(id: string) {
    const p = await this.prisma.sitePage.findUnique({ where: { id }, include: { blocks: { orderBy: { position: 'asc' } } } });
    if (!p) throw new NotFoundException('Page not found');
    return { ...p, ...this.flags(p.slug) };
  }

  private flags(slug: string) {
    const m = mainPage(slug);
    return { isHome: slug === 'home', isMain: !!m, url: m?.url ?? `/pages/${slug}` };
  }

  async createPage(dto: PageDto) {
    const slug = bad(() => cleanSlug(dto.slug?.trim() || dto.title));
    if (await this.prisma.sitePage.findUnique({ where: { slug } })) throw new ConflictException('Another page already uses this address');
    return this.prisma.sitePage.create({ data: { slug, title: dto.title.trim(), metaTitle: dto.metaTitle?.trim() || null, metaDescription: dto.metaDescription?.trim() || null } });
  }

  async updatePage(id: string, dto: UpdatePageDto) {
    const p = await this.page(id);
    const data: Prisma.SitePageUpdateInput = { updatedAt: new Date() };
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.metaTitle !== undefined) data.metaTitle = dto.metaTitle.trim() || null;
    if (dto.metaDescription !== undefined) data.metaDescription = dto.metaDescription.trim() || null;
    if (dto.status !== undefined) {
      if (p.isMain && dto.status !== 'PUBLISHED') throw new BadRequestException('A main page must stay published');
      data.status = dto.status;
    }
    if (dto.slug !== undefined && dto.slug !== p.slug) {
      if (p.isMain) throw new BadRequestException('The address of a main page cannot change');
      const slug = bad(() => cleanSlug(dto.slug!));
      if (await this.prisma.sitePage.findUnique({ where: { slug } })) throw new ConflictException('Another page already uses this address');
      data.slug = slug;
    }
    return this.prisma.sitePage.update({ where: { id }, data });
  }

  async deletePage(id: string) {
    const p = await this.page(id);
    if (p.isMain) throw new BadRequestException('A main page cannot be deleted');
    await this.prisma.sitePage.delete({ where: { id } });
  }

  preview(id: string) { return this.render.renderById(id); }

  // ---------- blocks ----------
  private async checkWidget(type: string, config: Record<string, unknown>) {
    if (type === 'WIDGET' && !(await this.prisma.siteWidget.findUnique({ where: { id: config.widgetId as string } }))) throw new BadRequestException('That widget no longer exists');
  }

  async addBlock(pageId: string, dto: BlockDto) {
    if (dto.type === 'BUILTIN') throw new BadRequestException('Built-in parts of a page cannot be added');
    const p = await this.page(pageId);
    if (p.blocks.length >= MAX_BLOCKS_PER_PAGE) throw new BadRequestException(`A page can hold ${MAX_BLOCKS_PER_PAGE} blocks`);
    const config = bad(() => cleanConfig(dto.type as BlockKind, dto.config));
    await this.checkWidget(dto.type, config);
    return this.prisma.siteBlock.create({ data: { pageId, type: dto.type, title: dto.title?.trim() || null, isActive: dto.isActive ?? true, config: config as Prisma.InputJsonValue, position: (p.blocks.at(-1)?.position ?? -1) + 1 } });
  }

  async updateBlock(id: string, dto: UpdateBlockDto) {
    const b = await this.prisma.siteBlock.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Block not found');
    const data: Prisma.SiteBlockUpdateInput = { updatedAt: new Date() };
    if (dto.title !== undefined) data.title = dto.title.trim() || null;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.config !== undefined) {
      // The part itself never changes; only its text can be edited (or put back to the original with content: null).
      const incoming = b.type === 'BUILTIN' ? { part: (b.config as any)?.part, content: (dto.config as any)?.content } : dto.config;
      const config = bad(() => cleanConfig(b.type as BlockKind, incoming));
      await this.checkWidget(b.type, config);
      data.config = config as Prisma.InputJsonValue;
    }
    return this.prisma.siteBlock.update({ where: { id }, data });
  }

  async deleteBlock(id: string) {
    const b = await this.prisma.siteBlock.findUnique({ where: { id }, select: { type: true } });
    if (b?.type === 'BUILTIN') throw new BadRequestException('A built-in part cannot be removed. Hide it instead');
    const r = await this.prisma.siteBlock.deleteMany({ where: { id } });
    if (!r.count) throw new NotFoundException('Block not found');
  }

  async reorder(pageId: string, ids: string[]) {
    const current = (await this.prisma.siteBlock.findMany({ where: { pageId }, select: { id: true }, orderBy: { position: 'asc' } })).map((b) => b.id);
    const next = bad(() => checkOrder(current, ids));
    await this.prisma.$transaction(next.map((id, i) => this.prisma.siteBlock.update({ where: { id }, data: { position: i } })));
    return this.page(pageId);
  }

  // ---------- layout as JSON (for developers) ----------
  async exportLayout(id: string) {
    const p = await this.page(id);
    return { title: p.title, slug: p.slug, blocks: p.blocks.map((b) => ({ type: b.type, title: b.title, isActive: b.isActive, config: b.config })) };
  }

  /** Replaces every block of a page with the given list. Everything is checked first, so a mistake changes nothing. */
  async importLayout(id: string, dto: LayoutDto) {
    const page = await this.page(id);
    const parts = dto.blocks.filter((b) => b.type === 'BUILTIN').map((b) => (b.config as any)?.part);
    for (const need of requiredParts(page.slug)) if (!parts.includes(need)) throw new BadRequestException(`This page must keep its built-in part "${need}"`);
    if (!page.isMain && parts.length) throw new BadRequestException('Built-in parts only belong on main pages');
    const clean = [];
    for (const [i, b] of dto.blocks.entries()) {
      const config = bad(() => { try { return cleanConfig(b.type as BlockKind, b.config); } catch (e: any) { throw new Error(`Block ${i + 1}: ${e.message}`); } });
      await this.checkWidget(b.type, config);
      clean.push({ pageId: id, type: b.type, title: b.title?.trim() || null, isActive: b.isActive ?? true, config: config as Prisma.InputJsonValue, position: i });
    }
    await this.prisma.$transaction([this.prisma.siteBlock.deleteMany({ where: { pageId: id } }), this.prisma.siteBlock.createMany({ data: clean }), this.prisma.sitePage.update({ where: { id }, data: { updatedAt: new Date() } })]);
    return this.page(id);
  }

  // ---------- widgets ----------
  async widgets() {
    const [rows, used] = await Promise.all([
      this.prisma.siteWidget.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.siteBlock.findMany({ where: { type: 'WIDGET' }, select: { config: true, page: { select: { id: true, title: true } } } }),
    ]);
    return rows.map((w) => ({ ...w, usedOn: used.filter((u) => (u.config as any)?.widgetId === w.id).map((u) => u.page) }));
  }

  async widget(id: string) {
    const w = (await this.widgets()).find((x) => x.id === id);
    if (!w) throw new NotFoundException('Widget not found');
    return w;
  }

  async createWidget(dto: WidgetDto) {
    const code = bad(() => cleanWidgetCode(dto));
    return this.prisma.siteWidget.create({ data: { name: dto.name.trim(), ...code, heightPx: dto.heightPx ?? 300, isActive: dto.isActive ?? true } });
  }

  async updateWidget(id: string, dto: UpdateWidgetDto) {
    await this.widget(id);
    const data: Prisma.SiteWidgetUpdateInput = { updatedAt: new Date() };
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.heightPx !== undefined) data.heightPx = dto.heightPx;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    Object.assign(data, bad(() => cleanWidgetCode({ html: dto.html ?? '', css: dto.css ?? '', js: dto.js ?? '' })), {});
    for (const k of ['html', 'css', 'js'] as const) if (dto[k] === undefined) delete (data as any)[k];
    return this.prisma.siteWidget.update({ where: { id }, data });
  }

  async deleteWidget(id: string) {
    const w = await this.widget(id);
    if (w.usedOn.length) throw new ConflictException(`Still used on: ${w.usedOn.map((p) => p.title).join(', ')}. Remove it from those pages first`);
    await this.prisma.siteWidget.delete({ where: { id } });
  }
}
