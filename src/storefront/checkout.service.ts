import { NotificationsService } from '../notifications/notifications.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthUser } from '../common/current-user.decorator';
import { referralAmount } from '../affiliates/affiliates.rules';
import { FulfilmentService } from '../orders/fulfilment.service';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { CheckoutDto } from './dto/storefront.dto';
import { PricingService } from './pricing.service';
import { addressText, pickWarehouse } from './storefront.rules';

@Injectable()
export class CheckoutService {
  constructor(private prisma: PrismaService, private pricing: PricingService, private orders: OrdersService, private fulfil: FulfilmentService, private notifications: NotificationsService, private config: ConfigService) {}

  /** Turns the saved basket into one order per seller. All orders are made together or none are. */
  async checkout(customerId: string, dto: CheckoutDto) {
    const [customer, address, cart] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: customerId } }),
      this.prisma.customerAddress.findFirst({ where: { id: dto.addressId, customerId } }),
      this.prisma.cart.findFirst({ where: { customerId, status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' }, include: { items: true } }),
    ]);
    if (!customer?.isActive) throw new BadRequestException('Your account is not active');
    // Off until email works on the server (REQUIRE_VERIFIED_EMAIL=true), because nobody could order otherwise.
    if (this.config.get('REQUIRE_VERIFIED_EMAIL') === 'true' && !customer.emailVerifiedAt) throw new ForbiddenException('Please confirm your email address first. We sent you a link; you can ask for a new one in your account.');
    if (!address) throw new BadRequestException('Choose a delivery address');
    if (!cart?.items.length) throw new BadRequestException('Your basket is empty');

    const quote = await this.pricing.quote(cart.items.map((i) => ({ skuId: i.skuId, qty: i.qty })));
    const bad = quote.sellers.flatMap((s) => s.items).filter((i) => i.problem);
    if (bad.length) {
      const why = (i: (typeof bad)[number]) => (i.problem === 'NOT_ENOUGH' ? `only ${i.available} left` : i.problem === 'OUT_OF_STOCK' ? 'out of stock' : 'no longer for sale');
      throw new ConflictException(`Please update your basket: ${bad.map((i) => `${i.productName}${i.variation ? ` (${i.variation})` : ''} is ${why(i)}`).join('; ')}`);
    }

    const warehouses = await this.prisma.warehouse.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!warehouses.length) throw new ConflictException('We cannot take orders right now');
    const kept = new Map((await this.prisma.sku.findMany({ where: { id: { in: cart.items.map((i) => i.skuId) } }, select: { id: true, ownStock: true, product: { select: { stockLocation: true } } } })).map((s) => [s.id, s]));
    // What a warehouse can supply for a line: its own stock, plus the seller's own units when the product keeps some, so the
    // warehouse is only asked for what the seller cannot cover. A product kept only by the seller needs nothing from the warehouse.
    const supply = (skuId: string, inWarehouse: number) => { const k = kept.get(skuId); return k?.product.stockLocation === 'OWN' ? Number.MAX_SAFE_INTEGER : k?.product.stockLocation === 'BOTH' ? inWarehouse + k.ownStock : inWarehouse; };
    const levels = await this.prisma.stockLevel.findMany({ where: { skuId: { in: cart.items.map((i) => i.skuId) }, warehouseId: { in: warehouses.map((w) => w.id) } }, select: { skuId: true, warehouseId: true, onHand: true, reserved: true } });
    const plan = quote.sellers.map((g) => {
      const stockByWh = warehouses.map((w) => ({ id: w.id, stock: Object.fromEntries(g.items.map((i) => [i.skuId, supply(i.skuId, levels.filter((l) => l.skuId === i.skuId && l.warehouseId === w.id).reduce((n, l) => n + Math.max(0, l.onHand - l.reserved), 0))])) }));
      const warehouseId = pickWarehouse(stockByWh, g.items.map((i) => ({ skuId: i.skuId, qty: i.qty })));
      if (!warehouseId) throw new ConflictException(`${g.sellerName}'s items are spread over warehouses that cannot ship them together right now. Please lower the quantities or try again later.`);
      return { g, warehouseId };
    });

    const affiliate = dto.affiliateCode ? await this.prisma.affiliate.findFirst({ where: { code: dto.affiliateCode.trim().toUpperCase(), status: 'ACTIVE' } }) : null;
    const actor = { id: customerId, role: 'CUSTOMER', sellerId: null } as unknown as AuthUser;
    const made = await this.prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      for (const { g, warehouseId } of plan) {
        const id = await this.orders.createIn(tx, actor, {
          source: 'STOREFRONT', sellerId: g.sellerId, warehouseId, customerName: address.recipient, customerPhone: address.phone, address: addressText(address),
          shippingMinor: g.shippingMinor, note: dto.note?.trim() || undefined, items: g.items.map((i) => ({ skuId: i.skuId, qty: i.qty, unitPriceMinor: i.unitPriceMinor })),
        }, { customerId, paymentMethod: dto.paymentMethod });
        ids.push(id);
        if (affiliate) {
          const o = await tx.order.findUniqueOrThrow({ where: { id }, select: { number: true, itemsMinor: true } });
          await tx.affiliateReferral.create({ data: { affiliateId: affiliate.id, orderId: id, orderNumber: o.number, orderMinor: o.itemsMinor, percent: affiliate.commissionPercent, amountMinor: referralAmount(o.itemsMinor, Number(affiliate.commissionPercent)) } });
        }
      }
      await tx.cart.update({ where: { id: cart.id }, data: { status: 'CONVERTED', convertedAt: new Date(), updatedAt: new Date() } });
      return ids;
    }, { timeout: 30_000 });

    const orders = await this.prisma.order.findMany({ where: { id: { in: made } }, orderBy: { number: 'asc' }, select: { id: true, number: true, totalMinor: true, sellerId: true, currency: true, seller: { select: { name: true } } } });
    for (const o of orders) await this.notifications.notify(o.sellerId, { kind: 'ORDER_PLACED', title: `New order #${o.number} from the shop`, body: `Total ${(o.totalMinor / 100).toFixed(2)} ${o.currency}`, link: `/seller/orders/${o.id}` });
    return {
      orders: orders.map((o) => ({ number: o.number, totalMinor: o.totalMinor, seller: o.seller.name })), totalMinor: orders.reduce((n, o) => n + o.totalMinor, 0),
      paymentMethod: dto.paymentMethod, bank: dto.paymentMethod === 'BANK_TRANSFER' ? await this.bank() : null,
    };
  }

  private bank() { return this.prisma.paymentInstruction.findFirst({ where: { isActive: true }, orderBy: { updatedAt: 'desc' }, select: { bankName: true, accountName: true, accountNumber: true, referenceHint: true } }); }

  // ---------- my orders ----------
  async list(customerId: string, page = 1) {
    const where = { customerId };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, orderBy: { placedAt: 'desc' }, take: 20, skip: (page - 1) * 20, select: { id: true, number: true, status: true, totalMinor: true, placedAt: true, paymentMethod: true, paidAt: true, seller: { select: { name: true } }, items: { select: { qty: true, productName: true } } } }),
      this.prisma.order.count({ where }),
    ]);
    return { total, page, pageSize: 20, rows: rows.map(({ seller, items, ...o }) => ({ ...o, seller: seller.name, itemCount: items.reduce((n, i) => n + i.qty, 0), firstItem: items[0]?.productName ?? '' })) };
  }

  async get(customerId: string, number: number) {
    const o = await this.prisma.order.findFirst({
      where: { number, customerId },
      include: { seller: { select: { name: true, slug: true } }, items: { select: { id: true, productName: true, variationLabel: true, skuCode: true, qty: true, unitPriceMinor: true } }, events: { orderBy: { createdAt: 'asc' }, select: { action: true, createdAt: true } } },
    });
    if (!o) throw new NotFoundException('Order not found');
    const { seller, items, events, commissionMinor, settlementId, createdById, ...order } = o;
    return { ...order, seller, items, events, canCancel: o.status === 'TO_PACK', bank: o.paymentMethod === 'BANK_TRANSFER' && !o.paidAt && o.status !== 'CANCELLED' ? await this.bank() : null };
  }

  /** Customers can cancel until the seller has started packing. */
  async cancel(customerId: string, number: number) {
    const o = await this.prisma.order.findFirst({ where: { number, customerId }, select: { id: true, status: true } });
    if (!o) throw new NotFoundException('Order not found');
    if (o.status !== 'TO_PACK') throw new BadRequestException('This order is already being packed or shipped, so it can no longer be cancelled here. Please contact support.');
    await this.fulfil.cancel({ id: customerId, role: 'CUSTOMER', sellerId: null } as unknown as AuthUser, o.id, 'Cancelled by the customer');
    return this.get(customerId, number);
  }
}
