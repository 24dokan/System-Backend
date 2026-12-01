import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { nextNumber, padCode } from '../common/counter.util';
import { paging } from '../common/paging';
import { toCsv } from '../import-export/csv.util';
import { PrismaService } from '../prisma/prisma.service';
import { endOfMalaysianDay, settlementTotals } from './commission.rules';
import { CancelSettlementDto, CommissionQuery, CreateSettlementDto, PayDto, PreviewQuery, SettlementQuery } from './dto/accounting.dto';

const startOfMalaysianDay = (day: string) => new Date(`${day}T00:00:00.000+08:00`);
const sum = (v: number | null | undefined) => v ?? 0;

/**
 * Money owed to sellers. A seller is owed the value of their shipped orders less the marketplace commission.
 * Admin groups shipped orders into a payout (a "settlement"), then records the bank transfer when it is made.
 */
@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService) {}

  // ---------- balances ----------

  /** For each seller: what is waiting to be paid out, what is being paid, and what has been paid. */
  async balances(search?: string) {
    const s = search?.trim();
    const sellers = await this.prisma.seller.findMany({
      where: { status: { in: ['APPROVED', 'SUSPENDED'] }, ...(s ? { name: { contains: s, mode: 'insensitive' as const } } : {}) },
      select: { id: true, name: true, status: true }, orderBy: { name: 'asc' },
    });
    const [unsettled, settlements] = await Promise.all([
      this.prisma.order.groupBy({ by: ['sellerId'], where: { status: 'SHIPPED', settlementId: null }, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } }),
      this.prisma.settlement.groupBy({ by: ['sellerId', 'status'], _sum: { netMinor: true, commissionMinor: true, grossMinor: true }, _max: { paidAt: true } }),
    ]);
    const rows = sellers.map((sel) => {
      const u = unsettled.find((x) => x.sellerId === sel.id);
      const pending = settlements.find((x) => x.sellerId === sel.id && x.status === 'PENDING');
      const paid = settlements.find((x) => x.sellerId === sel.id && x.status === 'PAID');
      const gross = sum(u?._sum.itemsMinor);
      const commission = sum(u?._sum.commissionMinor);
      return {
        sellerId: sel.id, seller: sel.name, sellerStatus: sel.status,
        unsettledOrders: u?._count._all ?? 0, unsettledGrossMinor: gross, unsettledCommissionMinor: commission, unsettledNetMinor: gross - commission,
        pendingNetMinor: sum(pending?._sum.netMinor), paidNetMinor: sum(paid?._sum.netMinor), paidCommissionMinor: sum(paid?._sum.commissionMinor), lastPaidAt: paid?._max.paidAt ?? null,
      };
    }).sort((a, b) => b.unsettledNetMinor - a.unsettledNetMinor || a.seller.localeCompare(b.seller));
    const total = (k: 'unsettledNetMinor' | 'pendingNetMinor' | 'paidNetMinor' | 'unsettledCommissionMinor' | 'paidCommissionMinor') => rows.reduce((n, r) => n + r[k], 0);
    return {
      rows,
      totals: { unsettledNetMinor: total('unsettledNetMinor'), pendingNetMinor: total('pendingNetMinor'), paidNetMinor: total('paidNetMinor'), commissionEarnedMinor: total('unsettledCommissionMinor') + total('paidCommissionMinor') },
    };
  }

  /** The same figures for one seller (their own earnings page). */
  async mine(user: AuthUser) {
    const sellerId = user.sellerId ?? '__none__';
    const { rows } = await this.balances();
    const row = rows.find((r) => r.sellerId === sellerId);
    const recent = await this.prisma.settlement.findMany({ where: { sellerId }, orderBy: { createdAt: 'desc' }, take: 5 });
    return { balance: row ?? null, recent };
  }

  // ---------- creating a payout ----------

  private eligible(sellerId: string, upTo: Date): Prisma.OrderWhereInput {
    return { sellerId, status: 'SHIPPED', settlementId: null, shippedAt: { lte: upTo } };
  }
  private cutOff(upTo?: string) {
    const end = upTo ? endOfMalaysianDay(upTo) : new Date();
    return end > new Date() ? new Date() : end;
  }

  /** What a payout would contain, before it is created. */
  async preview(q: PreviewQuery) {
    const where = this.eligible(q.sellerId, this.cutOff(q.upTo));
    const a = await this.prisma.order.aggregate({ where, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } });
    const gross = sum(a._sum.itemsMinor);
    const commission = sum(a._sum.commissionMinor);
    return { orderCount: a._count._all, grossMinor: gross, commissionMinor: commission, netMinor: gross - commission };
  }

  async create(user: AuthUser, dto: CreateSettlementDto) {
    const seller = await this.prisma.seller.findUnique({ where: { id: dto.sellerId }, select: { id: true } });
    if (!seller) throw new NotFoundException('Seller not found');
    const upTo = this.cutOff(dto.upTo);
    const id = await this.prisma.$transaction(async (tx) => {
      const orders = await tx.order.findMany({ where: this.eligible(dto.sellerId, upTo), select: { id: true, itemsMinor: true, commissionMinor: true } });
      if (!orders.length) throw new BadRequestException('No shipped orders are waiting to be paid out for this seller up to that date');
      const t = settlementTotals(orders);
      const created = await tx.settlement.create({
        data: { code: padCode('S', await nextNumber(tx, 'settlement', 0)), sellerId: dto.sellerId, ...t, upTo, note: dto.note?.trim() || null, createdById: user.id },
      });
      // Only orders that are still free are taken, so two admins cannot pay the same order twice.
      const claimed = await tx.order.updateMany({ where: { id: { in: orders.map((o) => o.id) }, settlementId: null }, data: { settlementId: created.id } });
      if (claimed.count !== orders.length) throw new BadRequestException('Some orders were paid out by someone else a moment ago. Try again.');
      return created.id;
    });
    return this.get(user, id);
  }

  // ---------- reading payouts ----------

  private scope(user: AuthUser): Prisma.SettlementWhereInput {
    return user.role === 'SELLER' ? { sellerId: user.sellerId ?? '__none__' } : {};
  }

  private listWhere(user: AuthUser, q: SettlementQuery): Prisma.SettlementWhereInput {
    const s = q.search?.trim();
    const range = { ...(q.from ? { gte: startOfMalaysianDay(q.from) } : {}), ...(q.to ? { lte: endOfMalaysianDay(q.to) } : {}) };
    const dated: Prisma.SettlementWhereInput = q.from || q.to ? (q.status === 'PAID' ? { paidAt: range } : { createdAt: range }) : {};
    return {
      ...dated,
      ...this.scope(user),
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.sellerId && user.role !== 'SELLER' ? { sellerId: q.sellerId } : {}),
      ...(s ? { OR: [{ code: { contains: s, mode: 'insensitive' as const } }, { paymentRef: { contains: s, mode: 'insensitive' as const } }, { seller: { name: { contains: s, mode: 'insensitive' as const } } }] } : {}),
    };
  }

  async list(user: AuthUser, q: SettlementQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const where = this.listWhere(user, q);
    const [rows, total, counts, totals] = await Promise.all([
      this.prisma.settlement.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset, include: { seller: { select: { name: true } } } }),
      this.prisma.settlement.count({ where }),
      this.prisma.settlement.groupBy({ by: ['status'], where: this.scope(user), _count: { _all: true } }),
      this.prisma.settlement.aggregate({ where, _sum: { grossMinor: true, commissionMinor: true, netMinor: true } }),
    ]);
    return {
      total, page, pageSize, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
      totals: { grossMinor: sum(totals._sum.grossMinor), commissionMinor: sum(totals._sum.commissionMinor), netMinor: sum(totals._sum.netMinor) },
      rows: rows.map(({ seller, ...r }) => ({ ...r, seller: seller.name })),
    };
  }

  async csv(user: AuthUser, q: SettlementQuery) {
    const rows = await this.prisma.settlement.findMany({ where: this.listWhere(user, q), orderBy: { createdAt: 'desc' }, take: 20000, include: { seller: { select: { name: true } } } });
    const rm = (n: number) => (n / 100).toFixed(2);
    return toCsv(['payout', 'seller', 'status', 'orders', 'items_rm', 'commission_rm', 'paid_to_seller_rm', 'created', 'paid', 'bank_reference'],
      rows.map((r) => [r.code, r.seller.name, r.status, r.orderCount, rm(r.grossMinor), rm(r.commissionMinor), rm(r.netMinor), r.createdAt.toISOString().slice(0, 10), r.paidAt ? r.paidAt.toISOString().slice(0, 10) : '', r.paymentRef ?? '']));
  }

  async get(user: AuthUser, id: string) {
    const s = await this.prisma.settlement.findFirst({
      where: { id, ...this.scope(user) },
      include: { seller: { select: { id: true, name: true } }, orders: { orderBy: { shippedAt: 'asc' }, select: { id: true, number: true, source: true, externalRef: true, shippedAt: true, itemsMinor: true, commissionMinor: true } } },
    });
    if (!s) throw new NotFoundException('Payout not found');
    const names = await this.prisma.user.findMany({ where: { id: { in: [s.createdById, ...(s.paidById ? [s.paidById] : [])] } }, select: { id: true, name: true, email: true } });
    const who = (uid?: string | null) => { const u = names.find((x) => x.id === uid); return u ? u.name || u.email : null; };
    return { ...s, createdBy: who(s.createdById), paidBy: who(s.paidById) };
  }

  // ---------- paying and cancelling ----------

  async markPaid(user: AuthUser, id: string, dto: PayDto) {
    const paidAt = dto.paidOn ? startOfMalaysianDay(dto.paidOn) : new Date();
    if (paidAt > new Date(Date.now() + 86400_000)) throw new BadRequestException('The payment date is in the future');
    const claimed = await this.prisma.settlement.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'PAID', paidAt, paidById: user.id, paymentRef: dto.reference.trim() } });
    if (!claimed.count) await this.explainNotPending(id);
    return this.get(user, id);
  }

  async cancel(user: AuthUser, id: string, dto: CancelSettlementDto) {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.settlement.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason.trim() } });
      if (!claimed.count) await this.explainNotPending(id);
      // The orders become payable again.
      await tx.order.updateMany({ where: { settlementId: id }, data: { settlementId: null } });
    });
    return this.get(user, id);
  }

  private async explainNotPending(id: string): Promise<never> {
    const s = await this.prisma.settlement.findUnique({ where: { id }, select: { status: true } });
    if (!s) throw new NotFoundException('Payout not found');
    throw new BadRequestException(s.status === 'PAID' ? 'This payout is already marked as paid' : 'This payout was cancelled');
  }

  // ---------- commission per order ----------

  /** Shipped orders with the commission taken on each. Admin sees every seller, a seller sees only their own. */
  async orders(user: AuthUser, q: CommissionQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const num = s && /^#?\d+$/.test(s) ? Number(s.replace('#', '')) : null;
    const where: Prisma.OrderWhereInput = {
      status: 'SHIPPED',
      ...(user.role === 'SELLER' ? { sellerId: user.sellerId ?? '__none__' } : q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.payout === 'unsettled' ? { settlementId: null } : q.payout === 'pending' ? { settlement: { status: 'PENDING' } } : q.payout === 'paid' ? { settlement: { status: 'PAID' } } : {}),
      ...(q.from || q.to ? { shippedAt: { ...(q.from ? { gte: startOfMalaysianDay(q.from) } : {}), ...(q.to ? { lte: endOfMalaysianDay(q.to) } : {}) } } : {}),
      ...(s ? { OR: [...(num !== null ? [{ number: num }] : []), { externalRef: { contains: s, mode: 'insensitive' as const } }, { seller: { name: { contains: s, mode: 'insensitive' as const } } }] } : {}),
    };
    const [rows, total, agg] = await Promise.all([
      this.prisma.order.findMany({
        where, orderBy: { shippedAt: 'desc' }, take: limit, skip: offset,
        select: {
          id: true, number: true, source: true, externalRef: true, shippedAt: true, itemsMinor: true, commissionMinor: true,
          seller: { select: { name: true } }, settlement: { select: { id: true, code: true, status: true } },
          items: { select: { qty: true, unitPriceMinor: true, commissionPercent: true } },
        },
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.aggregate({ where, _sum: { itemsMinor: true, commissionMinor: true } }),
    ]);
    const gross = sum(agg._sum.itemsMinor);
    const commission = sum(agg._sum.commissionMinor);
    return {
      total, page, pageSize, totals: { grossMinor: gross, commissionMinor: commission, netMinor: gross - commission },
      rows: rows.map(({ seller, items, ...o }) => {
        // Show one rate when every line has the same one, otherwise "mixed".
        const rates = [...new Set(items.map((i) => Number(i.commissionPercent)))];
        return { ...o, seller: seller.name, ratePercent: rates.length === 1 ? rates[0] : null, netMinor: o.itemsMinor - o.commissionMinor };
      }),
    };
  }
}
