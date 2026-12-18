import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { bannerHref, bannerIsLive } from '../marketing/marketing.rules';
import { FiltersService } from '../marketing/filters.service';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { FiltersQuery, ProductsQuery } from './dto/storefront.dto';
import { LIVE, PricingService } from './pricing.service';
import { MAX_LINE_QTY, packageCard, priceNow, stockLabel, variationLabel } from './storefront.rules';

const CANDIDATE_CAP = 3000;

type CatRow = { id: string; name: string; parentId: string | null };

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService, private pricing: PricingService, private filters: FiltersService, private media: MediaService) {}

  // ---------- categories ----------
  private async categories(): Promise<CatRow[]> {
    return this.prisma.category.findMany({ where: { isActive: true }, select: { id: true, name: true, parentId: true }, orderBy: { name: 'asc' } });
  }
  private subtree(all: CatRow[], id: string): string[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const c of all) if (c.parentId === out[i]) out.push(c.id);
    return out;
  }
  private ancestors(all: CatRow[], id: string): CatRow[] {
    const chain: CatRow[] = [];
    for (let c = all.find((x) => x.id === id); c; c = c.parentId ? all.find((x) => x.id === c!.parentId) : undefined) chain.unshift(c);
    return chain;
  }

  /** The category tree with how many live products sit in each (children included). Empty branches are hidden. */
  async categoryTree() {
    const [all, counts] = await Promise.all([this.categories(), this.prisma.product.groupBy({ by: ['categoryId'], where: { ...LIVE, skus: { some: { isActive: true } } }, _count: { _all: true } })]);
    const own = new Map(counts.map((c) => [c.categoryId, c._count._all]));
    const build = (parentId: string | null): any[] => all.filter((c) => c.parentId === parentId).map((c) => {
      const children = build(c.id);
      return { id: c.id, name: c.name, productCount: (own.get(c.id) ?? 0) + children.reduce((n, k) => n + k.productCount, 0), children };
    }).filter((c) => c.productCount > 0);
    return build(null);
  }

  // ---------- listing ----------
  private async cards(rows: any[]) {
    const promos = await this.pricing.promosFor(rows.map((r) => r.id));
    const stock = await this.pricing.stockFor(rows.flatMap((r) => r.skus.map((s: any) => s.id)));
    return rows.map((p) => {
      const prices = p.skus.map((s: any) => {
        const list = (promos.get(p.id) ?? []).filter((x) => !x.skuId || x.skuId === s.id);
        const best = list.reduce((m: number, x: any) => Math.min(m, x.type === 'PERCENT' ? s.priceMinor - Math.round((s.priceMinor * x.value) / 100) : s.priceMinor - x.value), s.priceMinor);
        return { now: Math.max(0, best), was: s.priceMinor };
      });
      const cheapest = prices.reduce((a: any, b: any) => (b.now < a.now ? b : a), prices[0]);
      const inStock = p.skus.some((s: any) => (stock.get(s.id) ?? 0) > 0);
      return {
        id: p.id, slug: p.seoSlug, name: p.name, mediaId: p.media[0]?.mediaId ?? null,
        seller: { id: p.seller.id, name: p.seller.name, slug: p.seller.slug }, category: { id: p.category.id, name: p.category.name },
        priceMinor: cheapest.now, compareAtMinor: cheapest.now < cheapest.was ? cheapest.was : null,
        priceVaries: new Set(prices.map((x: any) => x.now)).size > 1, inStock, variantCount: p.skus.length,
      };
    });
  }
  private readonly cardInclude = {
    seller: { select: { id: true, name: true, slug: true } }, category: { select: { id: true, name: true } },
    media: { orderBy: { position: 'asc' as const }, take: 1, select: { mediaId: true } }, skus: { where: { isActive: true }, select: { id: true, priceMinor: true } },
  };

  async products(q: ProductsQuery) {
    const all = await this.categories();
    const and: Prisma.ProductWhereInput[] = [{ ...LIVE, skus: { some: { isActive: true } } }];
    if (q.categoryId) and.push({ categoryId: { in: this.subtree(all, q.categoryId) } });
    if (q.sellerId) and.push({ sellerId: q.sellerId });
    if (q.sellerSlug) and.push({ seller: { slug: q.sellerSlug } });
    const s = q.search?.trim();
    if (s) and.push({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { description: { contains: s, mode: 'insensitive' } }, { skus: { some: { code: { contains: s, mode: 'insensitive' } } } }, { seller: { name: { contains: s, mode: 'insensitive' } } }, { category: { name: { contains: s, mode: 'insensitive' } } }] });
    for (const f of this.parseFilters(q.filters)) {
      if (f.kind === 'FEATURE') and.push({ features: { some: { featureId: f.featureId, value: { equals: f.value, mode: 'insensitive' } } } });
      else and.push({ options: { some: { name: { equals: f.name, mode: 'insensitive' }, values: { some: { value: { equals: f.value, mode: 'insensitive' } } } } } });
    }
    if (q.onSale) { const now = new Date(); and.push({ promotions: { some: { status: 'APPROVED', startsAt: { lte: now }, endsAt: { gt: now } } } }); }
    const rows = await this.prisma.product.findMany({ where: { AND: and }, include: this.cardInclude, orderBy: q.sort === 'name' ? { name: 'asc' } : { createdAt: 'desc' }, take: CANDIDATE_CAP });
    let cards = await this.cards(rows);
    if (q.minPriceMinor !== undefined) cards = cards.filter((c) => c.priceMinor >= q.minPriceMinor!);
    if (q.maxPriceMinor !== undefined) cards = cards.filter((c) => c.priceMinor <= q.maxPriceMinor!);
    if (q.inStock) cards = cards.filter((c) => c.inStock);
    if (q.sort === 'price_asc') cards.sort((a, b) => a.priceMinor - b.priceMinor);
    if (q.sort === 'price_desc') cards.sort((a, b) => b.priceMinor - a.priceMinor);
    const pageSize = q.pageSize ?? 24, page = q.page ?? 1;
    return { total: cards.length, page, pageSize, rows: cards.slice((page - 1) * pageSize, page * pageSize), category: q.categoryId ? this.ancestors(all, q.categoryId) : [] };
  }

  private parseFilters(raw?: string): ({ kind: 'FEATURE'; featureId: string; value: string } | { kind: 'OPTION'; name: string; value: string })[] {
    if (!raw) return [];
    try {
      const j = JSON.parse(raw);
      if (!Array.isArray(j) || j.length > 12) throw new Error();
      return j.map((f) => {
        if (typeof f?.value !== 'string' || !f.value || f.value.length > 80) throw new Error();
        if (f.kind === 'FEATURE' && typeof f.featureId === 'string' && /^[0-9a-f-]{36}$/i.test(f.featureId)) return { kind: 'FEATURE' as const, featureId: f.featureId, value: f.value };
        if (f.kind === 'OPTION' && typeof f.name === 'string' && f.name && f.name.length <= 60) return { kind: 'OPTION' as const, name: f.name, value: f.value };
        throw new Error();
      });
    } catch { throw new BadRequestException('The filter choices could not be read'); }
  }

  /** The filters a shop page offers, with the choices that exist inside that page's products. */
  async shopFilters(q: FiltersQuery) {
    const all = await this.categories();
    const chain = q.categoryId ? this.ancestors(all, q.categoryId).map((c) => c.id) : [];
    const defs = await this.prisma.productFilter.findMany({ where: { isActive: true, OR: [{ categoryId: null }, ...(chain.length ? [{ categoryId: { in: chain } }] : [])] }, orderBy: [{ position: 'asc' }, { name: 'asc' }] });
    const scope = q.categoryId ? this.subtree(all, q.categoryId) : null;
    const out: any[] = [];
    for (const f of defs) {
      const v: any = await this.filters.valuesFor(f, scope);
      if (v.bands ? v.bands.length : v.choices.some((c: any) => c.products > 0 || f.kind === 'STOCK')) out.push({ id: f.id, name: f.name, kind: f.kind, featureId: f.featureId, optionName: f.optionName, ...v });
    }
    return out;
  }

  // ---------- one product ----------
  async product(idOrSlug: string) {
    const isId = /^[0-9a-f-]{36}$/i.test(idOrSlug);
    const p = await this.prisma.product.findFirst({
      where: { ...LIVE, ...(isId ? { id: idOrSlug } : { seoSlug: idOrSlug }) },
      include: {
        seller: { select: { id: true, name: true, slug: true, logoMediaId: true } }, category: { select: { id: true, name: true } },
        media: { orderBy: { position: 'asc' }, select: { mediaId: true } },
        options: { orderBy: { position: 'asc' }, include: { values: { orderBy: { position: 'asc' } } } },
        features: { include: { feature: { select: { name: true } } } },
        skus: { where: { isActive: true }, orderBy: { priceMinor: 'asc' }, include: { values: { include: { optionValue: { include: { option: true } } } } } },
      },
    });
    if (!p || !p.skus.length) throw new NotFoundException('Product not found');
    const [promos, stock, all] = await Promise.all([this.pricing.promosFor([p.id]), this.pricing.stockFor(p.skus.map((s) => s.id)), this.categories()]);
    const skus = p.skus.map((s) => {
      const price = priceNow(s.priceMinor, s.id, promos.get(p.id) ?? []);
      const available = stock.get(s.id) ?? 0;
      return { id: s.id, code: s.code, label: s.name?.trim() || variationLabel(s.values), optionValueIds: s.values.map((v) => v.optionValueId), priceMinor: price.priceMinor, compareAtMinor: price.compareAtMinor, available: Math.min(available, MAX_LINE_QTY), stock: stockLabel(available) };
    });
    const related = await this.prisma.product.findMany({ where: { AND: [{ ...LIVE, skus: { some: { isActive: true } } }, { categoryId: p.categoryId, id: { not: p.id } }] }, include: this.cardInclude, orderBy: { createdAt: 'desc' }, take: 8 });
    return {
      id: p.id, slug: p.seoSlug, name: p.name, description: p.description, seller: p.seller, category: p.category, breadcrumb: this.ancestors(all, p.categoryId),
      media: p.media.map((m) => m.mediaId), options: p.options.map((o) => ({ id: o.id, name: o.name, values: o.values.map((v) => ({ id: v.id, value: v.value })) })),
      features: p.features.filter((f) => f.value).map((f) => ({ name: f.feature.name, value: f.value })), skus,
      seo: { title: p.metaTitle, description: p.metaDescription, imageMediaId: p.shareImageMediaId },
      related: await this.cards(related),
    };
  }

  // ---------- home ----------
  async home() {
    const now = new Date();
    const [banners, tree, fresh] = await Promise.all([
      this.prisma.banner.findMany({ where: { isActive: true }, orderBy: [{ placement: 'asc' }, { position: 'asc' }], include: { linkSeller: { select: { slug: true } } } }),
      this.categoryTree(),
      this.prisma.product.findMany({ where: { ...LIVE, skus: { some: { isActive: true } } }, include: this.cardInclude, orderBy: { createdAt: 'desc' }, take: 12 }),
    ]);
    const onSale = await this.prisma.product.findMany({ where: { ...LIVE, skus: { some: { isActive: true } }, promotions: { some: { status: 'APPROVED', startsAt: { lte: now }, endsAt: { gt: now } } } }, include: this.cardInclude, orderBy: { createdAt: 'desc' }, take: 12 });
    return {
      banners: banners.filter((b) => bannerIsLive(b, now)).map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle, linkUrl: bannerHref(b), mediaId: b.mediaId, imageUrl: b.imageUrl, colour: b.colour, placement: b.placement })),
      categories: tree, newArrivals: await this.cards(fresh), onSale: await this.cards(onSale),
    };
  }

  /** Counts a banner click. Public, and only counts banners that are showing. */
  async bannerClick(id: string) {
    await this.prisma.banner.updateMany({ where: { id, isActive: true }, data: { clicks: { increment: 1 } } });
  }

  // ---------- sellers and pictures ----------
  async seller(slug: string) {
    const s = await this.prisma.seller.findFirst({ where: { slug, status: 'APPROVED' }, select: { id: true, name: true, slug: true, logoMediaId: true, bannerMediaId: true, about: true, metaTitle: true, metaDescription: true, createdAt: true, profile: { select: { city: true, state: true } } } });
    if (!s) throw new NotFoundException('Store not found');
    const productCount = await this.prisma.product.count({ where: { ...LIVE, sellerId: s.id, skus: { some: { isActive: true } } } });
    const { profile, ...rest } = s;
    return { ...rest, location: [profile?.city, profile?.state].filter(Boolean).join(', ') || null, productCount };
  }

  // ---------- lists used by the page builder ----------
  private liveWhere(extra: Prisma.ProductWhereInput = {}): Prisma.ProductWhereInput { return { ...LIVE, skus: { some: { isActive: true } }, ...extra }; }

  /** Product cards in a given order of ids. Products that are not for sale are skipped. */
  async byIds(ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.prisma.product.findMany({ where: this.liveWhere({ id: { in: ids } }), include: this.cardInclude });
    const cards = await this.cards(rows);
    return ids.map((id) => cards.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  }

  /** The newest, on-sale, best-selling, category or store product lists. */
  async byRule(rule: { source: 'NEW' | 'SALE' | 'BEST' | 'CATEGORY' | 'SELLER'; categoryId?: string; sellerId?: string; limit: number }) {
    const now = new Date();
    if (rule.source === 'BEST') {
      const since = new Date(now.getTime() - 30 * 86_400_000);
      const sold = await this.prisma.orderItem.groupBy({ by: ['skuId'], where: { order: { placedAt: { gte: since }, status: { not: 'CANCELLED' } } }, _sum: { qty: true } });
      const skus = sold.length ? await this.prisma.sku.findMany({ where: { id: { in: sold.map((x) => x.skuId) } }, select: { id: true, productId: true } }) : [];
      const byProduct = new Map<string, number>();
      for (const x of sold) { const pid = skus.find((k) => k.id === x.skuId)?.productId; if (pid) byProduct.set(pid, (byProduct.get(pid) ?? 0) + (x._sum.qty ?? 0)); }
      const top = [...byProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, rule.limit * 3).map(([id]) => id);
      return (await this.byIds(top)).slice(0, rule.limit);
    }
    let where: Prisma.ProductWhereInput = this.liveWhere();
    if (rule.source === 'SALE') where = this.liveWhere({ promotions: { some: { status: 'APPROVED', startsAt: { lte: now }, endsAt: { gt: now } } } });
    if (rule.source === 'SELLER' && rule.sellerId) where = this.liveWhere({ sellerId: rule.sellerId });
    if (rule.source === 'CATEGORY' && rule.categoryId) where = this.liveWhere({ categoryId: { in: this.subtree(await this.categories(), rule.categoryId) } });
    return this.cards(await this.prisma.product.findMany({ where, include: this.cardInclude, orderBy: { createdAt: 'desc' }, take: rule.limit }));
  }

  /** How many live products each store has. */
  async storeCounts(sellerIds: string[]) {
    const rows = sellerIds.length ? await this.prisma.product.groupBy({ by: ['sellerId'], where: this.liveWhere({ sellerId: { in: sellerIds } }), _count: { _all: true } }) : [];
    return new Map(rows.map((r) => [r.sellerId, r._count._all]));
  }

  // ---------- campaigns ----------
  private bannerOut(b: any) { return b ? { id: b.id, title: b.title, subtitle: b.subtitle, linkUrl: b.linkUrl, imageUrl: b.imageUrl, colour: b.colour } : null; }

  /** Running campaigns. With `preview`, campaigns that are not running yet or already ended are listed too, so staff can see them. */
  async campaigns(preview = false) {
    const now = new Date();
    const rows = await this.prisma.campaign.findMany({ where: preview ? {} : { status: 'ACTIVE', OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, include: { banner: true }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((c) => ({ id: c.id, name: c.name, goal: c.goal, status: c.status, startsAt: c.startsAt, endsAt: c.endsAt, banner: this.bannerOut(c.banner) }));
  }

  async campaign(id: string, preview = false) {
    const c = await this.prisma.campaign.findUnique({ where: { id }, include: { banner: true } });
    const now = new Date();
    const running = !!c && c.status === 'ACTIVE' && (!c.startsAt || c.startsAt <= now) && (!c.endsAt || c.endsAt > now);
    if (!c || (!running && !preview)) throw new NotFoundException('This campaign is not running');
    // Staff-chosen products come first and in their order; with none chosen, the page shows what is on sale.
    const chosen = await this.prisma.campaignProduct.findMany({ where: { campaignId: id }, orderBy: { position: 'asc' }, select: { productId: true } });
    const products = chosen.length ? await this.byIds(chosen.map((x) => x.productId)) : await this.byRule({ source: 'SALE', limit: 24 });
    return { id: c.id, name: c.name, goal: c.goal, status: c.status, startsAt: c.startsAt, endsAt: c.endsAt, running, banner: this.bannerOut(c.banner), products };
  }

  /** Stores with a few details, for the store list page. */
  async stores() {
    const sellers = await this.prisma.seller.findMany({ where: { status: 'APPROVED' }, select: { id: true, name: true, slug: true, logoMediaId: true, bannerMediaId: true, about: true }, orderBy: { name: 'asc' }, take: 200 });
    const counts = await this.storeCounts(sellers.map((s) => s.id));
    return sellers.map((s) => ({ ...s, productCount: counts.get(s.id) ?? 0 })).filter((s) => s.productCount > 0);
  }

  /**
   * The seller packages and their prices, for the "Become a seller" page.
   * Public, because someone deciding whether to sell here has no account yet.
   */
  async packages() {
    const rows = await this.prisma.package.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      include: { features: { include: { feature: true }, orderBy: { feature: { displayOrder: 'asc' } } } },
    });
    return rows.map((p) => packageCard(p as never));
  }

  pictureUrl(id: string) { return this.media.publicDownloadUrl(id); }
}
