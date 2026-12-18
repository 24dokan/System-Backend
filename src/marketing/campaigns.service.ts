import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { nextNumber, padCode } from '../common/counter.util';
import { PrismaService } from '../prisma/prisma.service';
import { BookingDto, BookingQuery, BookingStatusUpdateDto, CampaignDto, CampaignQuery, UpdateCampaignDto } from './dto/marketing.dto';
import { budgetUsedPercent, canMoveBooking, overlaps } from './marketing.rules';

const toDate = (v?: string | null) => (v === undefined ? undefined : v === null || v === '' ? null : new Date(v));

@Injectable()
export class CampaignsService {
  constructor(private prisma: PrismaService) {}

  // ---------- campaigns ----------
  async list(q: CampaignQuery) {
    const rows = await this.prisma.campaign.findMany({
      where: q.status ? { status: q.status } : {}, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: { banner: { select: { title: true } }, _count: { select: { bookings: true } } },
    });
    const total = (k: 'budgetMinor' | 'spentMinor') => rows.reduce((n, r) => n + r[k], 0);
    return {
      totals: { budgetMinor: total('budgetMinor'), spentMinor: total('spentMinor') },
      rows: rows.map(({ banner, _count, ...c }) => ({ ...c, bannerTitle: banner?.title ?? null, bookingCount: _count.bookings, usedPercent: budgetUsedPercent(c.budgetMinor, c.spentMinor) })),
    };
  }

  async get(id: string) {
    const c = await this.prisma.campaign.findUnique({ where: { id }, include: { banner: { select: { title: true } } } });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  async create(user: AuthUser, dto: CampaignDto) {
    this.checkDates(dto.startsAt, dto.endsAt);
    await this.checkBanner(dto.bannerId);
    return this.prisma.campaign.create({ data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt), createdById: user.id } });
  }

  async update(id: string, dto: UpdateCampaignDto) {
    const c = await this.get(id);
    this.checkDates(dto.startsAt === undefined ? c.startsAt?.toISOString() : dto.startsAt ?? undefined, dto.endsAt === undefined ? c.endsAt?.toISOString() : dto.endsAt ?? undefined);
    await this.checkBanner(dto.bannerId);
    return this.prisma.campaign.update({ where: { id }, data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt), updatedAt: new Date() } });
  }

  /** The products staff chose for this campaign, in order. */
  async products(id: string) {
    await this.get(id);
    const rows = await this.prisma.campaignProduct.findMany({
      where: { campaignId: id }, orderBy: { position: 'asc' },
      include: { product: { select: { id: true, name: true, code: true, status: true, seller: { select: { name: true } }, media: { select: { mediaId: true }, orderBy: { position: 'asc' }, take: 1 } } } },
    });
    return rows.map((r) => ({ id: r.product.id, name: r.product.name, code: r.product.code, status: r.product.status, seller: r.product.seller.name, mediaId: r.product.media[0]?.mediaId ?? null }));
  }

  /** Replaces the whole list. Only approved products can be chosen; the order given is kept. */
  async setProducts(id: string, ids: string[]) {
    await this.get(id);
    const unique = [...new Set(ids)];
    if (unique.length) {
      const ok = await this.prisma.product.count({ where: { id: { in: unique }, status: 'APPROVED' } });
      if (ok !== unique.length) throw new BadRequestException('Only approved products can be added to a campaign');
    }
    await this.prisma.$transaction([
      this.prisma.campaignProduct.deleteMany({ where: { campaignId: id } }),
      this.prisma.campaignProduct.createMany({ data: unique.map((productId, position) => ({ campaignId: id, productId, position })) }),
    ]);
    return this.products(id);
  }

  /** A campaign with bookings cannot be deleted; end it instead. */
  async remove(id: string) {
    await this.get(id);
    const used = await this.prisma.adBooking.count({ where: { campaignId: id } });
    if (used) throw new ConflictException(`${used} ad booking(s) belong to this campaign. Set it to Ended instead of deleting it.`);
    await this.prisma.campaign.delete({ where: { id } });
  }

  // ---------- ad bookings ----------
  async bookings(q: BookingQuery) {
    const rows = await this.prisma.adBooking.findMany({
      where: { ...(q.status ? { status: q.status } : {}), ...(q.placement ? { placement: q.placement } : {}) }, orderBy: { startsAt: 'desc' },
      include: { seller: { select: { name: true } }, banner: { select: { title: true } }, campaign: { select: { name: true } } },
    });
    const live = rows.filter((r) => r.status !== 'CANCELLED');
    return {
      totals: { bookedMinor: live.reduce((n, r) => n + r.priceMinor, 0), count: live.length },
      rows: rows.map(({ seller, banner, campaign, ...b }) => ({ ...b, seller: seller?.name ?? null, bannerTitle: banner?.title ?? null, campaignName: campaign?.name ?? null })),
    };
  }

  async book(dto: BookingDto) {
    const startsAt = new Date(dto.startsAt), endsAt = new Date(dto.endsAt);
    if (!(endsAt > startsAt)) throw new BadRequestException('The end must be after the start');
    await this.checkBanner(dto.bannerId);
    if (dto.sellerId && !(await this.prisma.seller.findUnique({ where: { id: dto.sellerId } }))) throw new BadRequestException('Unknown seller');
    if (dto.campaignId && !(await this.prisma.campaign.findUnique({ where: { id: dto.campaignId } }))) throw new BadRequestException('Unknown campaign');
    return this.prisma.$transaction(async (tx) => {
      // One advertiser per slot at a time.
      const clash = (await tx.adBooking.findMany({ where: { placement: dto.placement, status: { not: 'CANCELLED' }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { code: true, startsAt: true, endsAt: true } }))
        .find((b) => overlaps({ startsAt, endsAt }, b));
      if (clash) throw new ConflictException(`This slot is already booked by ${clash.code} for part of that time`);
      const code = padCode('AD', await nextNumber(tx, 'adbooking'));
      return tx.adBooking.create({ data: { code, placement: dto.placement, startsAt, endsAt, sellerId: dto.sellerId, bannerId: dto.bannerId, campaignId: dto.campaignId, priceMinor: dto.priceMinor ?? 0, note: dto.note } });
    });
  }

  async setBookingStatus(id: string, dto: BookingStatusUpdateDto) {
    const b = await this.prisma.adBooking.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Booking not found');
    if (!canMoveBooking(b.status, dto.status)) throw new BadRequestException(`A ${b.status.toLowerCase()} booking cannot become ${dto.status.toLowerCase()}`);
    return this.prisma.adBooking.update({ where: { id }, data: { status: dto.status } });
  }

  private checkDates(a?: string, b?: string) {
    if (a && b && new Date(b) < new Date(a)) throw new BadRequestException('The end date must not be before the start date');
  }
  private async checkBanner(id?: string | null) {
    if (id && !(await this.prisma.banner.findUnique({ where: { id } }))) throw new BadRequestException('Unknown banner');
  }
}
