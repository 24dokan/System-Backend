import { availableAt } from '../inventory/stock.rules';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LivePromo, MAX_LINE_QTY, priceNow, sellable, shippingFor, FREE_SHIPPING_FROM_MINOR, variationLabel } from './storefront.rules';

export const LIVE = { status: { in: ['APPROVED' as const, 'PENDING_REVISION' as const] }, seller: { status: 'APPROVED' as const } };

export interface PricedLine {
  skuId: string; code: string; productId: string; productName: string; slug: string | null; variation: string;
  sellerId: string; sellerName: string; mediaId: string | null;
  unitPriceMinor: number; compareAtMinor: number | null; qty: number; lineMinor: number;
  available: number; problem: 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'NOT_ENOUGH' | null;
}

/** Works out what customers pay today: sale prices, stock and shipping. The server decides; the browser only sends variation and quantity. */
@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService) {}

  /** Live promotions per product, as of now. */
  async promosFor(productIds: string[]): Promise<Map<string, LivePromo[]>> {
    const now = new Date();
    const rows = productIds.length ? await this.prisma.promotion.findMany({ where: { productId: { in: productIds }, status: 'APPROVED', startsAt: { lte: now }, endsAt: { gt: now } }, select: { productId: true, type: true, value: true, skuId: true } }) : [];
    const m = new Map<string, LivePromo[]>();
    for (const r of rows) m.set(r.productId, [...(m.get(r.productId) ?? []), { type: r.type, value: r.value, skuId: r.skuId }]);
    return m;
  }

  /** Sellable units per variation, over all switched-on warehouses. */
  async stockFor(skuIds: string[]): Promise<Map<string, number>> {
    const [rows, skus] = skuIds.length ? await Promise.all([
      this.prisma.stockLevel.findMany({ where: { skuId: { in: skuIds }, warehouse: { isActive: true } }, select: { skuId: true, onHand: true, reserved: true } }),
      this.prisma.sku.findMany({ where: { id: { in: skuIds } }, select: { id: true, ownStock: true, product: { select: { stockLocation: true } } } }),
    ]) : [[], []];
    const by = new Map<string, { onHand: number; reserved: number }[]>();
    for (const r of rows) by.set(r.skuId, [...(by.get(r.skuId) ?? []), r]);
    const kept = new Map(skus.map((s) => [s.id, s]));
    return new Map(skuIds.map((id) => [id, availableAt(kept.get(id)?.product.stockLocation ?? 'PLATFORM', sellable(by.get(id) ?? []), kept.get(id)?.ownStock ?? 0)]));
  }

  async lines(items: { skuId: string; qty: number }[]) {
    const wanted = new Map<string, number>();
    for (const i of items) if (i.qty > 0) wanted.set(i.skuId, Math.min(MAX_LINE_QTY, (wanted.get(i.skuId) ?? 0) + i.qty));
    const ids = [...wanted.keys()];
    const skus = ids.length ? await this.prisma.sku.findMany({
      where: { id: { in: ids } },
      include: {
        values: { include: { optionValue: { include: { option: true } } } },
        product: { select: { id: true, name: true, seoSlug: true, status: true, sellerId: true, seller: { select: { id: true, name: true, status: true } }, media: { orderBy: { position: 'asc' }, take: 1, select: { mediaId: true } } } },
      },
    }) : [];
    const [promos, stock] = await Promise.all([this.promosFor([...new Set(skus.map((s) => s.productId))]), this.stockFor(skus.map((s) => s.id))]);
    const out: PricedLine[] = [];
    for (const id of ids) {
      const s = skus.find((x) => x.id === id);
      const qty = wanted.get(id)!;
      if (!s) continue; // a variation that no longer exists simply disappears from the basket
      const live = s.isActive && ['APPROVED', 'PENDING_REVISION'].includes(s.product.status) && s.product.seller.status === 'APPROVED';
      const p = priceNow(s.priceMinor, s.id, promos.get(s.productId) ?? []);
      const available = live ? stock.get(s.id) ?? 0 : 0;
      out.push({
        skuId: s.id, code: s.code, productId: s.productId, productName: s.product.name, slug: s.product.seoSlug, variation: s.name?.trim() || variationLabel(s.values),
        sellerId: s.product.seller.id, sellerName: s.product.seller.name, mediaId: s.product.media[0]?.mediaId ?? null,
        unitPriceMinor: p.priceMinor, compareAtMinor: p.compareAtMinor, qty, lineMinor: p.priceMinor * qty, available,
        problem: !live ? 'UNAVAILABLE' : available <= 0 ? 'OUT_OF_STOCK' : qty > available ? 'NOT_ENOUGH' : null,
      });
    }
    return out;
  }

  /** Lines grouped by seller (each seller ships its own parcel) with shipping and totals. Lines with a problem are not charged. */
  async quote(items: { skuId: string; qty: number }[]) {
    const lines = await this.lines(items);
    const groups = new Map<string, { sellerId: string; sellerName: string; items: PricedLine[] }>();
    for (const l of lines) {
      const g = groups.get(l.sellerId) ?? { sellerId: l.sellerId, sellerName: l.sellerName, items: [] };
      g.items.push(l); groups.set(l.sellerId, g);
    }
    const sellers = [...groups.values()].map((g) => {
      const buyable = g.items.filter((i) => !i.problem);
      const itemsMinor = buyable.reduce((n, i) => n + i.lineMinor, 0);
      const shippingMinor = shippingFor(itemsMinor);
      return { ...g, itemsMinor, shippingMinor, freeShippingGapMinor: itemsMinor > 0 && shippingMinor > 0 ? FREE_SHIPPING_FROM_MINOR - itemsMinor : 0 };
    });
    const itemsMinor = sellers.reduce((n, s) => n + s.itemsMinor, 0);
    const shippingMinor = sellers.reduce((n, s) => n + s.shippingMinor, 0);
    return {
      sellers, itemCount: lines.reduce((n, l) => n + l.qty, 0), itemsMinor, shippingMinor, totalMinor: itemsMinor + shippingMinor,
      hasProblems: lines.some((l) => l.problem), freeShippingFromMinor: FREE_SHIPPING_FROM_MINOR,
    };
  }
}
