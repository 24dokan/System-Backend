import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BannerDto, BannerQuery, UpdateBannerDto } from './dto/marketing.dto';
import { bannerHref, bannerIsLive } from './marketing.rules';

/** The store and campaign a banner points at, so the screens can name them and work out the link. */
const WITH_TARGET = {
  linkSeller: { select: { id: true, name: true, slug: true } },
  linkCampaign: { select: { id: true, name: true } },
} as const;

const toDate = (v?: string | null) => (v === undefined ? undefined : v === null || v === '' ? null : new Date(v));

@Injectable()
export class BannersService {
  constructor(private prisma: PrismaService) {}

  async list(q: BannerQuery) {
    const rows = await this.prisma.banner.findMany({
      where: q.placement ? { placement: q.placement } : {},
      orderBy: [{ placement: 'asc' }, { position: 'asc' }, { createdAt: 'desc' }],
      include: WITH_TARGET,
    });
    const now = new Date();
    return rows.map((b) => ({ ...b, live: bannerIsLive(b, now), href: bannerHref(b) }));
  }

  /** A banner goes to one place: a store or a campaign, not both. */
  private checkTarget(dto: { linkSellerId?: string | null; linkCampaignId?: string | null }) {
    if (dto.linkSellerId && dto.linkCampaignId) {
      throw new BadRequestException('A banner can link to a store or to a campaign, not to both.');
    }
  }

  async create(dto: BannerDto) {
    this.checkTarget(dto);
    const b = await this.prisma.banner.create({
      data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt) },
      include: WITH_TARGET,
    });
    return { ...b, href: bannerHref(b) };
  }

  async update(id: string, dto: UpdateBannerDto) {
    const current = await this.get(id);
    // Only the fields being sent are checked against what is already saved.
    this.checkTarget({
      linkSellerId: dto.linkSellerId === undefined ? current.linkSellerId : dto.linkSellerId,
      linkCampaignId: dto.linkCampaignId === undefined ? current.linkCampaignId : dto.linkCampaignId,
    });
    const b = await this.prisma.banner.update({
      where: { id },
      data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt), updatedAt: new Date() },
      include: WITH_TARGET,
    });
    return { ...b, href: bannerHref(b) };
  }

  async get(id: string) {
    const b = await this.prisma.banner.findUnique({ where: { id }, include: WITH_TARGET });
    if (!b) throw new NotFoundException('Banner not found');
    return b;
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.banner.delete({ where: { id } });
  }
}
