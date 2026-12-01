import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LIMITS, Severity, daysBetween, toPackSeverity, waited } from './discrepancies.rules';

export interface Finding { ref: string; detail: string; link?: string; severity: Severity; at?: Date | null }
export interface Check { code: string; title: string; about: string; total: number; findings: Finding[] }

const SHOWN = 100; // findings listed per check; the total is always the real count
const OPEN = `('TO_PACK','PACKED','WAITING_PICKUP')`;
const rm = (n: number) => `RM ${(n / 100).toFixed(2)}`;

/**
 * Looks for data that does not add up, so a person can fix it before it turns into a wrong parcel or a wrong payout.
 * Every check only reads. Nothing here changes data.
 */
@Injectable()
export class DiscrepanciesService {
  constructor(private prisma: PrismaService) {}

  private q<T>(sql: string, ...params: unknown[]) { return this.prisma.$queryRawUnsafe<T[]>(sql, ...params); }

  async run() {
    const now = new Date();
    const checks = await Promise.all([
      this.reservedMismatch(), this.allocationShort(), this.orderTotals(), this.lateToPack(), this.stuckPacked(),
      this.returnsWaiting(), this.payoutDue(), this.payoutTotals(), this.noCourier(), this.stockNotForSale(),
    ]);
    const all = checks.flatMap((c) => c.findings);
    return {
      checkedAt: now,
      summary: { high: all.filter((f) => f.severity === 'high').length, medium: all.filter((f) => f.severity === 'medium').length, low: all.filter((f) => f.severity === 'low').length, problems: checks.reduce((n, c) => n + c.total, 0) },
      checks,
    };
  }

  private build(code: string, title: string, about: string, total: number, findings: Finding[]): Check {
    return { code, title, about, total, findings: findings.slice(0, SHOWN) };
  }

  /** Units set aside on a shelf must match the orders that claim them. */
  private async reservedMismatch() {
    const rows = await this.q<{ code: string; wh: string; location: string; reserved: number; allocated: number }>(`
      SELECT s."code", w."code" AS "wh", l."location", l."reserved"::int AS "reserved", COALESCE(a."q", 0)::int AS "allocated"
      FROM "StockLevel" l JOIN "Sku" s ON s."id" = l."skuId" JOIN "Warehouse" w ON w."id" = l."warehouseId"
      LEFT JOIN (SELECT "stockLevelId", SUM("qty") AS "q" FROM "StockAllocation" GROUP BY 1) a ON a."stockLevelId" = l."id"
      WHERE l."reserved" <> COALESCE(a."q", 0) ORDER BY s."code" LIMIT 500`);
    return this.build('RESERVED_MISMATCH', 'Reserved stock does not match orders',
      'The number of units set aside on a shelf differs from what open orders are holding there. Count the shelf and fix it with a stock adjustment.', rows.length,
      rows.map((r) => ({ ref: `${r.code} · ${r.wh}${r.location ? ` · ${r.location}` : ''}`, detail: `${r.reserved} reserved, but open orders hold ${r.allocated}`, link: '/admin/stock', severity: 'high' as const })));
  }

  /** An open order must have all its units set aside. */
  private async allocationShort() {
    const rows = await this.q<{ id: string; number: number; code: string; qty: number; allocated: number }>(`
      SELECT o."id", o."number", i."skuCode" AS "code", i."qty"::int AS "qty", COALESCE(SUM(a."qty"), 0)::int AS "allocated"
      FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" LEFT JOIN "StockAllocation" a ON a."orderItemId" = i."id"
      WHERE o."status" IN ${OPEN} GROUP BY o."id", o."number", i."id", i."skuCode", i."qty"
      HAVING i."qty" <> COALESCE(SUM(a."qty"), 0) ORDER BY o."number" LIMIT 500`);
    return this.build('ALLOCATION_SHORT', 'Open orders without all their stock set aside',
      'An order that has not shipped should hold every unit it needs. Open the order and check the shelves before packing it.', rows.length,
      rows.map((r) => ({ ref: `Order #${r.number} · ${r.code}`, detail: `${r.qty} ordered, ${r.allocated} set aside`, link: `/admin/orders/${r.id}`, severity: 'high' as const })));
  }

  /** Item lines and totals must add up. */
  private async orderTotals() {
    const rows = await this.q<{ id: string; number: number; items: number; lines: number; total: number; expected: number }>(`
      SELECT o."id", o."number", o."itemsMinor"::int AS "items", COALESCE(SUM(i."qty" * i."unitPriceMinor"), 0)::int AS "lines", o."totalMinor"::int AS "total",
        (o."itemsMinor" + o."shippingMinor" - o."discountMinor")::int AS "expected"
      FROM "Order" o LEFT JOIN "OrderItem" i ON i."orderId" = o."id" GROUP BY o."id"
      HAVING o."itemsMinor" <> COALESCE(SUM(i."qty" * i."unitPriceMinor"), 0) OR o."totalMinor" <> o."itemsMinor" + o."shippingMinor" - o."discountMinor"
      ORDER BY o."number" LIMIT 500`);
    return this.build('ORDER_TOTALS', 'Order totals that do not add up',
      'The items, shipping and discount do not give the total shown. Reports and payouts use these figures, so check the order.', rows.length,
      rows.map((r) => ({
        ref: `Order #${r.number}`, link: `/admin/orders/${r.id}`, severity: 'high' as const,
        detail: r.items !== r.lines ? `Items are recorded as ${rm(r.items)} but the lines add up to ${rm(r.lines)}` : `Total is ${rm(r.total)} but items + shipping - discount is ${rm(r.expected)}`,
      })));
  }

  /** Orders nobody has packed yet. */
  private async lateToPack() {
    const rows = await this.q<{ id: string; number: number; seller: string; placedAt: Date }>(`
      SELECT o."id", o."number", s."name" AS "seller", o."placedAt" FROM "Order" o JOIN "Seller" s ON s."id" = o."sellerId"
      WHERE o."status" = 'TO_PACK' AND o."placedAt" < NOW() - ($1::int * INTERVAL '1 day') ORDER BY o."placedAt" LIMIT 500`, LIMITS.toPackDays);
    const now = new Date();
    const findings = rows.map((r) => { const d = daysBetween(r.placedAt, now); return { ref: `Order #${r.number} · ${r.seller}`, detail: `Placed ${waited(d)} ago and still waiting to be packed`, link: `/admin/orders/${r.id}`, severity: toPackSeverity(d) ?? ('medium' as Severity), at: r.placedAt }; });
    return this.build('LATE_TO_PACK', 'Orders waiting too long to be packed', `Not packed after ${LIMITS.toPackDays} days (urgent after ${LIMITS.toPackHighDays}). Marketplaces penalise late shipping.`, rows.length, findings);
  }

  /** Packed parcels the courier has not collected. */
  private async stuckPacked() {
    const rows = await this.q<{ id: string; number: number; seller: string; status: string; packedAt: Date }>(`
      SELECT o."id", o."number", s."name" AS "seller", o."status"::text AS "status", o."packedAt" FROM "Order" o JOIN "Seller" s ON s."id" = o."sellerId"
      WHERE o."status" IN ('PACKED','WAITING_PICKUP') AND o."packedAt" < NOW() - ($1::int * INTERVAL '1 day') ORDER BY o."packedAt" LIMIT 500`, LIMITS.packedDays);
    const now = new Date();
    return this.build('STUCK_PACKED', 'Parcels packed but not collected', `Packed more than ${LIMITS.packedDays} days ago and the courier has not taken them.`, rows.length,
      rows.map((r) => ({ ref: `Order #${r.number} · ${r.seller}`, detail: `${r.status === 'PACKED' ? 'Packed' : 'Waiting for pickup'}, packed ${waited(daysBetween(r.packedAt, now))} ago`, link: '/admin/shipments', severity: 'medium' as const, at: r.packedAt })));
  }

  /** Returned units sitting uninspected. */
  private async returnsWaiting() {
    const rows = await this.q<{ code: string; status: string; sku: string; qty: number; receivedAt: Date }>(`
      SELECT r."code", r."status"::text AS "status", s."code" AS "sku", r."qty"::int AS "qty", r."receivedAt" FROM "ReturnRecord" r JOIN "Sku" s ON s."id" = r."skuId"
      WHERE (r."status" = 'TO_INSPECT' AND r."receivedAt" < NOW() - ($1::int * INTERVAL '1 day')) OR (r."status" = 'SELLER_CHECK' AND r."receivedAt" < NOW() - ($2::int * INTERVAL '1 day'))
      ORDER BY r."receivedAt" LIMIT 500`, LIMITS.returnInspectDays, LIMITS.sellerCheckDays);
    const now = new Date();
    return this.build('RETURNS_WAITING', 'Returns waiting too long', `Not inspected after ${LIMITS.returnInspectDays} days, or waiting on the seller for more than ${LIMITS.sellerCheckDays}. The units cannot be sold until this is settled.`, rows.length,
      rows.map((r) => ({ ref: `${r.code} · ${r.sku}`, detail: `${r.qty} unit(s), ${r.status === 'TO_INSPECT' ? 'not inspected' : 'waiting for the seller'} for ${waited(daysBetween(r.receivedAt, now))}`, link: '/admin/returns', severity: 'medium' as const, at: r.receivedAt })));
  }

  /** Money owed to a seller for too long. */
  private async payoutDue() {
    const rows = await this.q<{ id: string; seller: string; orders: number; items: number; commission: number; oldest: Date }>(`
      SELECT s."id", s."name" AS "seller", COUNT(*)::int AS "orders", SUM(o."itemsMinor")::int AS "items", SUM(o."commissionMinor")::int AS "commission", MIN(o."shippedAt") AS "oldest"
      FROM "Order" o JOIN "Seller" s ON s."id" = o."sellerId"
      WHERE o."status" = 'SHIPPED' AND o."settlementId" IS NULL AND o."shippedAt" < NOW() - ($1::int * INTERVAL '1 day')
      GROUP BY s."id", s."name" ORDER BY MIN(o."shippedAt") LIMIT 500`, LIMITS.payoutDueDays);
    const now = new Date();
    return this.build('PAYOUT_DUE', 'Sellers waiting to be paid', `Orders shipped more than ${LIMITS.payoutDueDays} days ago that are not in any payout yet.`, rows.length,
      rows.map((r) => ({ ref: r.seller, detail: `${r.orders} order(s), ${rm(r.items - r.commission)} to pay out, oldest shipped ${waited(daysBetween(r.oldest, now))} ago`, link: '/admin/accounting', severity: 'medium' as const, at: r.oldest })));
  }

  /** A payout's totals must equal its orders. */
  private async payoutTotals() {
    const rows = await this.q<{ code: string; gross: number; items: number; commission: number; orderCommission: number }>(`
      SELECT st."code", st."grossMinor"::int AS "gross", COALESCE(SUM(o."itemsMinor"), 0)::int AS "items", st."commissionMinor"::int AS "commission", COALESCE(SUM(o."commissionMinor"), 0)::int AS "orderCommission"
      FROM "Settlement" st LEFT JOIN "Order" o ON o."settlementId" = st."id" WHERE st."status" <> 'CANCELLED' GROUP BY st."id"
      HAVING st."grossMinor" <> COALESCE(SUM(o."itemsMinor"), 0) OR st."commissionMinor" <> COALESCE(SUM(o."commissionMinor"), 0) ORDER BY st."code" LIMIT 500`);
    return this.build('PAYOUT_TOTALS', 'Payouts that do not match their orders',
      "A payout's amounts differ from the orders in it. Do not pay it until someone has checked.", rows.length,
      rows.map((r) => ({ ref: r.code, detail: `Payout says items ${rm(r.gross)} and commission ${rm(r.commission)}, its orders say ${rm(r.items)} and ${rm(r.orderCommission)}`, link: '/admin/settlements', severity: 'high' as const })));
  }

  /** Shipped without a courier recorded. */
  private async noCourier() {
    const rows = await this.q<{ id: string; number: number; seller: string; shippedAt: Date }>(`
      SELECT o."id", o."number", s."name" AS "seller", o."shippedAt" FROM "Order" o JOIN "Seller" s ON s."id" = o."sellerId"
      WHERE o."status" = 'SHIPPED' AND o."courier" IS NULL AND o."shippedAt" > NOW() - ($1::int * INTERVAL '1 day') ORDER BY o."shippedAt" DESC LIMIT 500`, LIMITS.noCourierDays);
    return this.build('NO_COURIER', 'Shipped without a courier', `Orders shipped in the last ${LIMITS.noCourierDays} days where nobody noted who collected the parcel.`, rows.length,
      rows.map((r) => ({ ref: `Order #${r.number} · ${r.seller}`, detail: 'No courier recorded, so a missing parcel cannot be traced', link: `/admin/orders/${r.id}`, severity: 'low' as const, at: r.shippedAt })));
  }

  /** Stock sitting on shelves for something that cannot be sold. */
  private async stockNotForSale() {
    const rows = await this.q<{ code: string; product: string; status: string; active: boolean; units: number }>(`
      SELECT s."code", p."name" AS "product", p."status"::text AS "status", s."isActive" AS "active", SUM(l."onHand")::int AS "units"
      FROM "StockLevel" l JOIN "Sku" s ON s."id" = l."skuId" JOIN "Product" p ON p."id" = s."productId"
      WHERE l."onHand" > 0 AND (p."status" NOT IN ('APPROVED','PENDING_REVISION') OR s."isActive" = false) GROUP BY s."id", s."code", p."name", p."status", s."isActive" ORDER BY s."code" LIMIT 500`);
    return this.build('NOT_FOR_SALE', 'Stock for items that are not on sale',
      'Units are on the shelf, but the product is not approved or the variation is switched off. Ask the seller to collect it or turn the variation back on.', rows.length,
      rows.map((r) => ({ ref: `${r.code} · ${r.product}`, detail: `${r.units} unit(s) in stock, ${r.active ? `product is ${r.status.toLowerCase().replace('_', ' ')}` : 'variation is switched off'}`, link: '/admin/stock', severity: 'low' as const })));
  }
}
