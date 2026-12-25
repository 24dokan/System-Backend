import { Injectable, NotFoundException } from '@nestjs/common';
import { bannerHref, bannerIsLive } from '../marketing/marketing.rules';
import { PrismaService } from '../prisma/prisma.service';
import { mainPage } from '../website/website.rules';
import { CatalogService } from './catalog.service';

/** Turns a saved page into what the shop draws: each block with the data it needs, worked out fresh on every visit. */
@Injectable()
export class PageRenderService {
  constructor(private prisma: PrismaService, private catalog: CatalogService) {}

  /** A main page (home, become-a-seller, stores, ...) always exists. A new shop starts with its default blocks. */
  async ensureMain(slug: string) {
    const def = mainPage(slug);
    if (!def) return null;
    const found = await this.prisma.sitePage.findUnique({ where: { slug } });
    if (found) return found;
    try {
      return await this.prisma.sitePage.create({
        data: { slug, title: def.title, status: 'PUBLISHED', blocks: { create: def.blocks.map((b, i) => ({ type: b.type, title: b.title, position: i, config: b.config as any })) } },
      });
    } catch {
      return this.prisma.sitePage.findUniqueOrThrow({ where: { slug } }); // another visitor created it first
    }
  }

  async ensureHome() { return this.ensureMain('home'); }

  /** `preview` is for staff: unpublished pages and switched-off blocks are included, and flagged. */
  async page(slug: string, preview = false) {
    await this.ensureMain(slug);
    const page = await this.prisma.sitePage.findUnique({ where: { slug }, include: { blocks: { orderBy: { position: 'asc' } } } });
    if (!page || (page.status !== 'PUBLISHED' && !preview)) throw new NotFoundException('Page not found');
    return this.render(page, preview);
  }

  async renderById(id: string) {
    const page = await this.prisma.sitePage.findUnique({ where: { id }, include: { blocks: { orderBy: { position: 'asc' } } } });
    if (!page) throw new NotFoundException('Page not found');
    return this.render(page, true);
  }

  private async render(page: any, preview: boolean) {
    const blocks = [];
    for (const b of page.blocks.filter((x: any) => preview || x.isActive)) {
      let data: unknown = null;
      try { data = await this.data(b, preview); } catch { data = null; } // one broken block must not break the page
      blocks.push({ id: b.id, type: b.type, title: b.title, config: b.config, inactive: !b.isActive, data });
    }
    return { id: page.id, slug: page.slug, title: page.title, status: page.status, metaTitle: page.metaTitle, metaDescription: page.metaDescription, blocks };
  }

  private async data(b: any, preview: boolean): Promise<unknown> {
    const c = (b.config ?? {}) as any;
    const now = new Date();
    switch (b.type) {
      case 'BANNERS': {
        const rows = c.mode === 'PICK'
          ? await this.prisma.banner.findMany({ where: { id: { in: c.bannerIds ?? [] } }, include: { linkSeller: { select: { slug: true } } } })
          : await this.prisma.banner.findMany({ where: { placement: c.placement ?? 'HOME_TOP' }, orderBy: [{ position: 'asc' }], include: { linkSeller: { select: { slug: true } } } });
        const ordered = c.mode === 'PICK' ? (c.bannerIds as string[]).map((id) => rows.find((r) => r.id === id)).filter(Boolean) as typeof rows : rows;
        return ordered.filter((r) => preview || bannerIsLive(r, now)).map((r) => ({ id: r.id, title: r.title, subtitle: r.subtitle, linkUrl: bannerHref(r), mediaId: r.mediaId, imageUrl: r.imageUrl, colour: r.colour, live: bannerIsLive(r, now) }));
      }
      case 'PRODUCTS':
        return c.source === 'HAND' ? this.catalog.byIds(c.productIds ?? []) : this.catalog.byRule({ source: c.source, categoryId: c.categoryId, sellerId: c.sellerId, limit: c.limit ?? 10 });
      case 'CATEGORIES': {
        const tree = await this.catalog.categoryTree();
        if (!c.ids?.length) return tree.map(({ id, name, productCount }) => ({ id, name, productCount }));
        const flat: any[] = [];
        const walk = (nodes: any[]) => nodes.forEach((n) => { flat.push(n); walk(n.children); });
        walk(tree);
        return (c.ids as string[]).map((id) => flat.find((n) => n.id === id)).filter(Boolean).map(({ id, name, productCount }: any) => ({ id, name, productCount }));
      }
      case 'STORES': {
        const sellers = await this.prisma.seller.findMany({ where: { id: { in: c.sellerIds ?? [] }, status: 'APPROVED' }, select: { id: true, name: true, slug: true, logoMediaId: true, bannerMediaId: true, about: true } });
        const counts = await this.catalog.storeCounts(sellers.map((s) => s.id));
        return (c.sellerIds as string[]).map((id) => sellers.find((s) => s.id === id)).filter(Boolean).map((s: any) => ({ ...s, productCount: counts.get(s.id) ?? 0 }));
      }
      case 'WIDGET': {
        const w = await this.prisma.siteWidget.findUnique({ where: { id: c.widgetId } });
        return w && (w.isActive || preview) ? { id: w.id, name: w.name, html: w.html, css: w.css, js: w.js, heightPx: w.heightPx } : null;
      }
      default:
        return null;
    }
  }
}
