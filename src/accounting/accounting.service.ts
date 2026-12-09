import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { nextNumber, padCode } from '../common/counter.util';
import { paging } from '../common/paging';
import { toCsv } from '../import-export/csv.util';
import { PrismaService } from '../prisma/prisma.service';
import { orderFor, sortRows } from '../common/sorting';
import { CurrencyService } from '../currency/currency.service';
import { BASE_CURRENCY } from '../currency/currency.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { endOfMalaysianDay, settlementTotals } from './commission.rules';
import { BalancesQuery, CancelSettlementDto, CommissionQuery, CreateSettlementDto, IncomeQuery, LifecycleQuery, PayDto, PreviewQuery, SettlementQuery } from './dto/accounting.dto';
import { buildIncome } from './income.rules';
import { HOLD_DAYS, PAYOUT_STAGES, PayoutStage, STAGE_INFO, dueAt, payableBefore, shippedRange, stageOf } from './payout.rules';

const startOfMalaysianDay = (day: string) => new Date(`${day}T00:00:00.000+08:00`);
const sum = (v: number | null | undefined) => v ?? 0;
const money = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;

type Dir = 'asc' | 'desc';
const SETTLEMENT_SORTS = {
  code: (d: Dir) => ({ code: d }), seller: (d: Dir) => ({ seller: { name: d } }), status: (d: Dir) => ({ status: d }), orders: (d: Dir) => ({ orderCount: d }),
  items: (d: Dir) => ({ grossMinor: d }), commission: (d: Dir) => ({ commissionMinor: d }), net: (d: Dir) => ({ netMinor: d }),
  created: (d: Dir) => ({ createdAt: d }), paid: (d: Dir) => ({ paidAt: d }), currency: (d: Dir) => ({ currency: d }),
};
const COMMISSION_SORTS = {
  number: (d: Dir) => ({ number: d }), seller: (d: Dir) => ({ seller: { name: d } }), shipped: (d: Dir) => ({ shippedAt: d }),
  items: (d: Dir) => ({ itemsMinor: d }), commission: (d: Dir) => ({ commissionMinor: d }),
};
const LIFECYCLE_SORTS = {
  number: (d: Dir) => ({ number: d }), seller: (d: Dir) => ({ seller: { name: d } }), shipped: (d: Dir) => ({ shippedAt: d }), due: (d: Dir) => ({ shippedAt: d }),
  items: (d: Dir) => ({ itemsMinor: d }), commission: (d: Dir) => ({ commissionMinor: d }),
};

/**
 * Money owed to sellers. A seller is owed the value of their shipped orders less the marketplace commission.
 * Admin groups shipped orders into a payout (a "settlement"), then records the bank transfer when it is made.
 */
@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService, private currencies: CurrencyService) {}

  // ---------- what the marketplace earns ----------

  /**
   * The marketplace's own income, apart from what it owes sellers: package fees (confirmed bank transfers from sellers)
   * and the commission kept on shipped orders. Package fees are never part of a payout.
   */
  async income(q: IncomeQuery) {
    const today = new Date(Date.now() + 8 * 3600_000);
    const from = q.from ?? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1)).toISOString().slice(0, 10);
    const to = q.to ?? today.toISOString().slice(0, 10);
    if (from > to) throw new BadRequestException('The start date is after the end date');
    if ((Date.parse(to) - Date.parse(from)) / 86400_000 > 731) throw new BadRequestException('Choose a range of at most two years');
    const start = startOfMalaysianDay(from), end = endOfMalaysianDay(to);

    const [payments, commission, rates] = await Promise.all([
      this.prisma.subscriptionPayment.findMany({
        where: { confirmedAt: { gte: start, lte: end } }, orderBy: { confirmedAt: 'desc' },
        include: { subscription: { select: { package: { select: { name: true } }, seller: { select: { id: true, name: true } } } } },
      }),
      this.prisma.$queryRaw<{ month: string; minor: number; orders: number }[]>`
        SELECT to_char("shippedAt" + interval '8 hours', 'YYYY-MM') AS month,
               COALESCE(SUM("commissionMinor"), 0)::int AS minor, COUNT(*)::int AS orders
        FROM "Order"
        WHERE status = 'SHIPPED' AND currency = ${BASE_CURRENCY} AND "shippedAt" >= ${start} AND "shippedAt" <= ${end}
        GROUP BY 1`,
      this.currencies.rates(),
    ]);
    const built = buildIncome(from, to, payments, commission.map((c) => ({ month: c.month, minor: c.minor })), rates);

    const byPackage = new Map<string, { package: string; payments: number; baseMinor: number }>();
    for (const p of payments) {
      const base = built.converted.get(p.id);
      if (base === undefined) continue;
      const name = p.subscription.package.name;
      const row = byPackage.get(name) ?? { package: name, payments: 0, baseMinor: 0 };
      row.payments++; row.baseMinor += base;
      byPackage.set(name, row);
    }
    return {
      from, to, currency: BASE_CURRENCY,
      totals: { ...built.totals, packagePayments: payments.length - built.unconverted, commissionOrders: commission.reduce((n, c) => n + c.orders, 0) },
      months: built.months,
      byPackage: [...byPackage.values()].sort((a, b) => b.baseMinor - a.baseMinor),
      payments: payments.slice(0, 200).map((p) => ({
        id: p.id, confirmedAt: p.confirmedAt, seller: p.subscription.seller.name, sellerId: p.subscription.seller.id, package: p.subscription.package.name,
        amountMinor: p.amountMinor, currency: p.currency, baseMinor: built.converted.get(p.id) ?? null, reference: p.reference,
      })),
      unconverted: built.unconverted,
    };
  }

  // ---------- balances ----------

  /** For each seller: what is waiting to be paid out, what is being paid, and what has been paid. */
  async balances(q: BalancesQuery = {}) {
    const s = q.search?.trim();
    const currency = q.currency ?? BASE_CURRENCY;
    const sellers = await this.prisma.seller.findMany({
      where: { status: { in: ['APPROVED', 'SUSPENDED'] }, ...(s ? { name: { contains: s, mode: 'insensitive' as const } } : {}) },
      select: { id: true, name: true, status: true }, orderBy: { name: 'asc' },
    });
    const [unsettled, settlements] = await Promise.all([
      this.prisma.order.groupBy({ by: ['sellerId'], where: { status: 'SHIPPED', settlementId: null, currency }, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } }),
      this.prisma.settlement.groupBy({ by: ['sellerId', 'status'], where: { currency }, _sum: { netMinor: true, commissionMinor: true, grossMinor: true }, _max: { paidAt: true } }),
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
    const sorted = sortRows(rows, q.sort, {
      seller: (r) => r.seller, orders: (r) => r.unsettledOrders, items: (r) => r.unsettledGrossMinor, commission: (r) => r.unsettledCommissionMinor,
      owed: (r) => r.unsettledNetMinor, inPayout: (r) => r.pendingNetMinor, paid: (r) => r.paidNetMinor, lastPaid: (r) => (r.lastPaidAt ? r.lastPaidAt.getTime() : null),
    });
    const total = (k: 'unsettledNetMinor' | 'pendingNetMinor' | 'paidNetMinor' | 'unsettledCommissionMinor' | 'paidCommissionMinor') => rows.reduce((n, r) => n + r[k], 0);
    return {
      currency, rows: sorted,
      totals: { unsettledNetMinor: total('unsettledNetMinor'), pendingNetMinor: total('pendingNetMinor'), paidNetMinor: total('paidNetMinor'), commissionEarnedMinor: total('unsettledCommissionMinor') + total('paidCommissionMinor') },
    };
  }

  /** The same figures for one seller (their own earnings page). */
  async mine(user: AuthUser) {
    const sellerId = user.sellerId ?? '__none__';
    const { rows } = await this.balances({});
    const row = rows.find((r) => r.sellerId === sellerId);
    const recent = await this.prisma.settlement.findMany({ where: { sellerId }, orderBy: { createdAt: 'desc' }, take: 5 });
    return { balance: row ?? null, recent };
  }

  // ---------- creating a payout ----------

  private eligible(sellerId: string, upTo: Date, currency: string, dueOnly = false): Prisma.OrderWhereInput {
    // "Due only" leaves out orders still inside their 21-day hold.
    const limit = dueOnly ? new Date(Math.min(upTo.getTime(), payableBefore().getTime())) : upTo;
    return { sellerId, status: 'SHIPPED', settlementId: null, currency, shippedAt: { lte: limit } };
  }
  private cutOff(upTo?: string) {
    const end = upTo ? endOfMalaysianDay(upTo) : new Date();
    return end > new Date() ? new Date() : end;
  }

  /** What a payout would contain, before it is created. */
  async preview(q: PreviewQuery) {
    const currency = q.currency ?? BASE_CURRENCY;
    const where = this.eligible(q.sellerId, this.cutOff(q.upTo), currency, q.dueOnly);
    const a = await this.prisma.order.aggregate({ where, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } });
    const gross = sum(a._sum.itemsMinor);
    const commission = sum(a._sum.commissionMinor);
    return { currency, orderCount: a._count._all, grossMinor: gross, commissionMinor: commission, netMinor: gross - commission };
  }

  /**
   * Creates a payout. With `orderIds` it pays exactly those orders ("pay by order"). Without, it takes every order that is
   * waiting ("pay the whole thing"), or only the due and late ones with `dueOnly`. With a `reference` it is marked paid at once.
   */
  async create(user: AuthUser, dto: CreateSettlementDto) {
    const seller = await this.prisma.seller.findUnique({ where: { id: dto.sellerId }, select: { id: true } });
    if (!seller) throw new NotFoundException('Seller not found');
    const currency = dto.currency ?? BASE_CURRENCY;
    const upTo = this.cutOff(dto.upTo);
    const paidAt = dto.reference ? (dto.paidOn ? startOfMalaysianDay(dto.paidOn) : new Date()) : null;
    if (paidAt && paidAt > new Date(Date.now() + 86400_000)) throw new BadRequestException('The payment date is in the future');
    const picked = dto.orderIds ? [...new Set(dto.orderIds)] : null;
    const id = await this.prisma.$transaction(async (tx) => {
      const where: Prisma.OrderWhereInput = picked
        ? { id: { in: picked }, sellerId: dto.sellerId, status: 'SHIPPED', settlementId: null, currency }
        : this.eligible(dto.sellerId, upTo, currency, dto.dueOnly);
      const orders = await tx.order.findMany({ where, select: { id: true, itemsMinor: true, commissionMinor: true } });
      if (picked && orders.length !== picked.length) throw new BadRequestException('Some of the chosen orders cannot be paid out. They may already be in a payout, not shipped yet, or in another currency. Refresh and try again.');
      if (!orders.length) throw new BadRequestException(dto.dueOnly ? 'No orders are due for this seller yet' : 'No shipped orders are waiting to be paid out for this seller up to that date');
      const t = settlementTotals(orders);
      const created = await tx.settlement.create({
        data: {
          code: padCode('S', await nextNumber(tx, 'settlement', 0)), sellerId: dto.sellerId, currency, ...t, upTo, note: dto.note?.trim() || (picked ? `Paid by order (${orders.length} chosen)` : null), createdById: user.id,
          ...(paidAt ? { status: 'PAID' as const, paidAt, paidById: user.id, paymentRef: dto.reference!.trim() } : {}),
        },
      });
      // Only orders that are still free are taken, so two admins cannot pay the same order twice.
      const claimed = await tx.order.updateMany({ where: { id: { in: orders.map((o) => o.id) }, settlementId: null }, data: { settlementId: created.id } });
      if (claimed.count !== orders.length) throw new BadRequestException('Some orders were paid out by someone else a moment ago. Try again.');
      return created.id;
    });
    const made = await this.get(user, id);
    await this.notifications.notify(dto.sellerId, paidAt
      ? { kind: 'PAYOUT_PAID', title: `Payout ${made.code} was paid`, body: `${money(made.netMinor, made.currency)} for ${made.orderCount} order(s). Bank reference ${made.paymentRef}.`, link: '/seller/earnings' }
      : { kind: 'PAYOUT_CREATED', title: `Payout ${made.code} is being prepared`, body: `${money(made.netMinor, made.currency)} for ${made.orderCount} order(s).`, link: '/seller/earnings' });
    return made;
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
      ...(q.currency ? { currency: q.currency } : {}),
      ...(q.sellerId && user.role !== 'SELLER' ? { sellerId: q.sellerId } : {}),
      ...(s ? { OR: [{ code: { contains: s, mode: 'insensitive' as const } }, { paymentRef: { contains: s, mode: 'insensitive' as const } }, { seller: { name: { contains: s, mode: 'insensitive' as const } } }] } : {}),
    };
  }

  async list(user: AuthUser, q: SettlementQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const where = this.listWhere(user, q);
    const [rows, total, counts, totals] = await Promise.all([
      this.prisma.settlement.findMany({ where, orderBy: orderFor(q.sort, SETTLEMENT_SORTS, [{ createdAt: 'desc' }, { id: 'asc' }]), take: limit, skip: offset, include: { seller: { select: { name: true } } } }),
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
    return toCsv(['payout', 'seller', 'currency', 'status', 'orders', 'items_rm', 'commission_rm', 'paid_to_seller_rm', 'created', 'paid', 'bank_reference'],
      rows.map((r) => [r.code, r.seller.name, r.currency, r.status, r.orderCount, rm(r.grossMinor), rm(r.commissionMinor), rm(r.netMinor), r.createdAt.toISOString().slice(0, 10), r.paidAt ? r.paidAt.toISOString().slice(0, 10) : '', r.paymentRef ?? '']));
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
    const done = await this.get(user, id);
    await this.notifications.notify(done.sellerId, { kind: 'PAYOUT_PAID', title: `Payout ${done.code} was paid`, body: `${money(done.netMinor, done.currency)} for ${done.orderCount} order(s). Bank reference ${done.paymentRef}.`, link: '/seller/earnings' });
    return done;
  }

  async cancel(user: AuthUser, id: string, dto: CancelSettlementDto) {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.settlement.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason.trim() } });
      if (!claimed.count) await this.explainNotPending(id);
      // The orders become payable again.
      await tx.order.updateMany({ where: { settlementId: id }, data: { settlementId: null } });
    });
    const done = await this.get(user, id);
    await this.notifications.notify(done.sellerId, { kind: 'PAYOUT_CANCELLED', title: `Payout ${done.code} was cancelled`, body: dto.reason.trim(), link: '/seller/earnings' });
    return done;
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
      ...(q.currency ? { currency: q.currency } : {}),
      ...(user.role === 'SELLER' ? { sellerId: user.sellerId ?? '__none__' } : q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.payout === 'unsettled' ? { settlementId: null } : q.payout === 'pending' ? { settlement: { status: 'PENDING' } } : q.payout === 'paid' ? { settlement: { status: 'PAID' } } : {}),
      ...(q.from || q.to ? { shippedAt: { ...(q.from ? { gte: startOfMalaysianDay(q.from) } : {}), ...(q.to ? { lte: endOfMalaysianDay(q.to) } : {}) } } : {}),
      ...(s ? { OR: [...(num !== null ? [{ number: num }] : []), { externalRef: { contains: s, mode: 'insensitive' as const } }, { seller: { name: { contains: s, mode: 'insensitive' as const } } }] } : {}),
    };
    const [rows, total, agg] = await Promise.all([
      this.prisma.order.findMany({
        where, orderBy: orderFor(q.sort, COMMISSION_SORTS, [{ shippedAt: 'desc' }, { id: 'asc' }]), take: limit, skip: offset,
        select: {
          id: true, number: true, source: true, externalRef: true, shippedAt: true, itemsMinor: true, commissionMinor: true, currency: true,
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

  // ---------- payout lifecycle ----------

  /** Which orders sit in a stage right now. Orders in a payout are told apart by the payout's status; the rest by how long ago they shipped. */
  private stageWhere(stage: PayoutStage, now: Date): Prisma.OrderWhereInput {
    if (stage === 'IN_PAYOUT') return { status: 'SHIPPED', settlement: { status: 'PENDING' } };
    if (stage === 'PAID') return { status: 'SHIPPED', settlement: { status: 'PAID' } };
    return { status: 'SHIPPED', settlementId: null, shippedAt: shippedRange(stage, now) };
  }

  /**
   * Shipped orders by stage: holding (the first 14 days), coming soon (the last 7 days before it is due), due, late,
   * in a payout, and paid. Pass `stage` to also list the orders in one stage. Pass `sellerId` for one vendor.
   */
  async lifecycle(user: AuthUser, q: LifecycleQuery) {
    const now = new Date();
    const currency = q.currency ?? BASE_CURRENCY;
    const sellerId = user.role === 'SELLER' ? user.sellerId ?? '__none__' : q.sellerId;
    const base: Prisma.OrderWhereInput = { currency, ...(sellerId ? { sellerId } : {}) };
    const stages = await Promise.all(PAYOUT_STAGES.map(async (stage) => {
      const a = await this.prisma.order.aggregate({ where: { ...base, ...this.stageWhere(stage, now) }, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } });
      const gross = sum(a._sum.itemsMinor), commission = sum(a._sum.commissionMinor);
      return { stage, ...STAGE_INFO[stage], count: a._count._all, grossMinor: gross, commissionMinor: commission, netMinor: gross - commission };
    }));
    // Money in other currencies is not added into these totals. Say how much there is, so it is not forgotten.
    const others = await this.prisma.order.groupBy({ by: ['currency'], where: { status: 'SHIPPED', settlementId: null, currency: { not: currency }, ...(sellerId ? { sellerId } : {}) }, _count: { _all: true } });
    const out: Record<string, unknown> = { currency, holdDays: HOLD_DAYS, stages, otherCurrencies: others.map((o) => ({ currency: o.currency, orders: o._count._all })) };
    if (q.stage) {
      const { page, pageSize, limit, offset } = paging(q);
      // ALL is every shipped order, whatever stage it sits in, so the screen opens on the whole picture.
      const where = { ...base, ...(q.stage === 'ALL' ? { status: 'SHIPPED' as const } : this.stageWhere(q.stage as PayoutStage, now)) };
      const [rows, total] = await Promise.all([
        this.prisma.order.findMany({
          where, orderBy: orderFor(q.sort, LIFECYCLE_SORTS, [{ shippedAt: 'asc' }, { id: 'asc' }]), take: limit, skip: offset,
          select: { id: true, number: true, source: true, externalRef: true, shippedAt: true, itemsMinor: true, commissionMinor: true, currency: true, sellerId: true, seller: { select: { name: true } }, settlement: { select: { id: true, code: true, status: true } } },
        }),
        this.prisma.order.count({ where }),
      ]);
      out.page = page; out.pageSize = pageSize; out.total = total;
      out.rows = rows.map(({ seller, settlement, ...o }) => ({
        ...o, seller: seller.name, settlement, netMinor: o.itemsMinor - o.commissionMinor,
        dueAt: o.shippedAt ? dueAt(o.shippedAt) : null, stage: stageOf({ shippedAt: o.shippedAt, settlementStatus: settlement?.status ?? null }, now),
      }));
    }
    return out;
  }

  /** Every vendor with how much sits in each stage, so the admin can see who is owed money and who is late. */
  async vendors(q: BalancesQuery) {
    const now = new Date();
    const currency = q.currency ?? BASE_CURRENCY;
    const s = q.search?.trim();
    const sellers = await this.prisma.seller.findMany({
      where: { status: { in: ['APPROVED', 'SUSPENDED'] }, ...(s ? { name: { contains: s, mode: 'insensitive' as const } } : {}) },
      select: { id: true, name: true, status: true }, orderBy: { name: 'asc' },
    });
    const grouped = await Promise.all(PAYOUT_STAGES.map((stage) =>
      this.prisma.order.groupBy({ by: ['sellerId'], where: { currency, ...this.stageWhere(stage, now) }, _count: { _all: true }, _sum: { itemsMinor: true, commissionMinor: true } })));
    const rows = sellers.map((sel) => {
      const stages = Object.fromEntries(PAYOUT_STAGES.map((stage, i) => {
        const g = grouped[i].find((x) => x.sellerId === sel.id);
        return [stage, { count: g?._count._all ?? 0, netMinor: sum(g?._sum.itemsMinor) - sum(g?._sum.commissionMinor) }];
      })) as Record<PayoutStage, { count: number; netMinor: number }>;
      return {
        sellerId: sel.id, seller: sel.name, sellerStatus: sel.status, stages,
        payableCount: stages.DUE.count + stages.LATE.count, payableNetMinor: stages.DUE.netMinor + stages.LATE.netMinor,
      };
    });
    // Vendors with something to pay come first, the most overdue at the top.
    rows.sort((a, b) => b.stages.LATE.netMinor - a.stages.LATE.netMinor || b.payableNetMinor - a.payableNetMinor || a.seller.localeCompare(b.seller));
    const sorted = sortRows(rows, q.sort, {
      seller: (r) => r.seller, holding: (r) => r.stages.HOLDING.netMinor, comingSoon: (r) => r.stages.COMING_SOON.netMinor, due: (r) => r.stages.DUE.netMinor,
      late: (r) => r.stages.LATE.netMinor, inPayout: (r) => r.stages.IN_PAYOUT.netMinor, paid: (r) => r.stages.PAID.netMinor, payable: (r) => r.payableNetMinor,
    });
    const totals = Object.fromEntries(PAYOUT_STAGES.map((stage) => [stage, { count: rows.reduce((n, r) => n + r.stages[stage].count, 0), netMinor: rows.reduce((n, r) => n + r.stages[stage].netMinor, 0) }]));
    return { currency, holdDays: HOLD_DAYS, rows: sorted, totals };
  }
}
