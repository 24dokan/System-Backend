import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paging } from '../common/paging';
import { normaliseEmail } from '../customers/customers.rules';
import { PrismaService } from '../prisma/prisma.service';
import { canMoveReferral, makeCode, referralAmount, totalsByStatus } from './affiliates.rules';
import { AffiliateDto, AffiliateQuery, PayReferralDto, ReferralDto, ReferralQuery, UpdateAffiliateDto } from './dto/affiliates.dto';

@Injectable()
export class AffiliatesService {
  constructor(private prisma: PrismaService) {}

  async list(q: AffiliateQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const where: Prisma.AffiliateWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' as const } }, { email: { contains: s, mode: 'insensitive' as const } }, { code: { contains: s, mode: 'insensitive' as const } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.affiliate.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset, include: { referrals: { select: { status: true, amountMinor: true } } } }),
      this.prisma.affiliate.count({ where }),
    ]);
    return { total, page, pageSize, rows: rows.map(({ referrals, ...a }) => ({ ...a, commissionPercent: Number(a.commissionPercent), referralCount: referrals.length, ...totalsByStatus(referrals) })) };
  }

  async create(dto: AffiliateDto) {
    const email = normaliseEmail(dto.email);
    if (await this.prisma.affiliate.findUnique({ where: { email } })) throw new ConflictException('An affiliate with this email already exists');
    for (let i = 0; i < 8; i++) {
      const code = makeCode(dto.name);
      if (await this.prisma.affiliate.findUnique({ where: { code } })) continue;
      return this.prisma.affiliate.create({ data: { name: dto.name.trim(), email, code, commissionPercent: dto.commissionPercent ?? 5, payoutDetails: dto.payoutDetails, status: dto.status ?? 'ACTIVE' } });
    }
    throw new ConflictException('Could not make a unique code, please try again');
  }

  async update(id: string, dto: UpdateAffiliateDto) {
    await this.get(id);
    return this.prisma.affiliate.update({ where: { id }, data: dto });
  }

  async get(id: string) {
    const a = await this.prisma.affiliate.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Affiliate not found');
    return { ...a, commissionPercent: Number(a.commissionPercent) };
  }

  // ---------- referrals ----------
  async referrals(q: ReferralQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const num = s && /^#?\d+$/.test(s) ? Number(s.replace('#', '')) : null;
    const where: Prisma.AffiliateReferralWhereInput = {
      ...(q.affiliateId ? { affiliateId: q.affiliateId } : {}),
      ...(['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(q.status ?? '') ? { status: q.status as never } : {}),
      ...(num !== null ? { orderNumber: num } : s ? { affiliate: { name: { contains: s, mode: 'insensitive' as const } } } : {}),
    };
    const [rows, total, all] = await Promise.all([
      this.prisma.affiliateReferral.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset, include: { affiliate: { select: { name: true, code: true } } } }),
      this.prisma.affiliateReferral.count({ where }),
      this.prisma.affiliateReferral.findMany({ where, select: { status: true, amountMinor: true } }),
    ]);
    return { total, page, pageSize, totals: totalsByStatus(all), rows: rows.map(({ affiliate, ...r }) => ({ ...r, percent: Number(r.percent), affiliate: affiliate.name, code: affiliate.code })) };
  }

  /** Credits an affiliate with a share of an order. An order can earn commission only once. */
  async addReferral(affiliateId: string, dto: ReferralDto) {
    const a = await this.get(affiliateId);
    if (a.status !== 'ACTIVE') throw new BadRequestException('Only active affiliates can earn commission');
    const order = await this.prisma.order.findUnique({ where: { number: dto.orderNumber }, select: { id: true, number: true, status: true, itemsMinor: true } });
    if (!order) throw new NotFoundException(`Order #${dto.orderNumber} not found`);
    if (order.status === 'CANCELLED') throw new BadRequestException('A cancelled order cannot earn commission');
    if (await this.prisma.affiliateReferral.findUnique({ where: { orderId: order.id } })) throw new ConflictException(`Order #${order.number} already earned affiliate commission`);
    return this.prisma.affiliateReferral.create({ data: { affiliateId, orderId: order.id, orderNumber: order.number, orderMinor: order.itemsMinor, percent: a.commissionPercent, amountMinor: referralAmount(order.itemsMinor, a.commissionPercent) } });
  }

  async approve(id: string) { return this.move(id, 'APPROVED', {}); }
  async reject(id: string) { return this.move(id, 'REJECTED', {}); }
  async pay(id: string, dto: PayReferralDto) { return this.move(id, 'PAID', { paidAt: new Date(), paymentRef: dto.reference.trim() }); }

  private async move(id: string, to: 'APPROVED' | 'REJECTED' | 'PAID', data: Prisma.AffiliateReferralUpdateInput) {
    const r = await this.prisma.affiliateReferral.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Referral not found');
    if (!canMoveReferral(r.status, to)) throw new BadRequestException(`A ${r.status.toLowerCase()} referral cannot become ${to.toLowerCase()}`);
    // The old status is part of the update, so two people clicking at once cannot both win.
    const done = await this.prisma.affiliateReferral.updateMany({ where: { id, status: r.status }, data: { ...(data as object), status: to } });
    if (!done.count) throw new ConflictException('Someone else just changed this referral');
    return { ok: true };
  }
}
