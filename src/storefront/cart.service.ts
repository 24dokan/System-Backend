import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CartLineDto } from './dto/storefront.dto';
import { LIVE, PricingService } from './pricing.service';
import { MAX_LINE_QTY, mergeLines } from './storefront.rules';

/** The saved basket of a logged-in customer. Every change refreshes `updatedAt`, which is what "abandoned" is measured from. */
@Injectable()
export class CartService {
  constructor(private prisma: PrismaService, private pricing: PricingService) {}

  private async active(customerId: string) {
    const found = await this.prisma.cart.findFirst({ where: { customerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' }, include: { items: true } });
    if (found) return found;
    return this.prisma.cart.create({ data: { customerId }, include: { items: true } });
  }

  async get(customerId: string) {
    const cart = await this.active(customerId);
    return this.pricing.quote(cart.items.map((i) => ({ skuId: i.skuId, qty: i.qty })));
  }

  /** Sets the quantity of one variation. Zero removes it. */
  async setItem(customerId: string, skuId: string, qty: number) {
    const cart = await this.active(customerId);
    if (qty <= 0) await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id, skuId } });
    else {
      const sku = await this.prisma.sku.findFirst({ where: { id: skuId, isActive: true, product: { ...LIVE } }, select: { priceMinor: true } });
      if (!sku) throw new BadRequestException('This item is no longer for sale');
      const q = Math.min(qty, MAX_LINE_QTY);
      await this.prisma.cartItem.upsert({ where: { cartId_skuId: { cartId: cart.id, skuId } }, update: { qty: q, unitPriceMinor: sku.priceMinor }, create: { cartId: cart.id, skuId, qty: q, unitPriceMinor: sku.priceMinor } });
    }
    await this.prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    return this.get(customerId);
  }

  /** Adds a guest basket (kept in the browser) to the saved one after login. Items that cannot be bought are skipped. */
  async merge(customerId: string, lines: CartLineDto[]) {
    const cart = await this.active(customerId);
    const ok = await this.prisma.sku.findMany({ where: { id: { in: lines.map((l) => l.skuId) }, isActive: true, product: { ...LIVE } }, select: { id: true, priceMinor: true } });
    const price = new Map(ok.map((s) => [s.id, s.priceMinor]));
    const merged = mergeLines(cart.items.map((i) => ({ skuId: i.skuId, qty: i.qty })), lines.filter((l) => l.qty > 0 && price.has(l.skuId)));
    for (const l of merged) {
      const unit = price.get(l.skuId) ?? cart.items.find((i) => i.skuId === l.skuId)!.unitPriceMinor;
      await this.prisma.cartItem.upsert({ where: { cartId_skuId: { cartId: cart.id, skuId: l.skuId } }, update: { qty: l.qty }, create: { cartId: cart.id, skuId: l.skuId, qty: l.qty, unitPriceMinor: unit } });
    }
    await this.prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    return this.get(customerId);
  }
}
