import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BannerDto, BannerQuery, UpdateBannerDto } from './dto/marketing.dto';
import { bannerIsLive } from './marketing.rules';

const toDate = (v?: string | null) => (v === undefined ? undefined : v === null || v === '' ? null : new Date(v));

@Injectable()
export class BannersService {
  constructor(private prisma: PrismaService) {}

  async list(q: BannerQuery) {
    const rows = await this.prisma.banner.findMany({ where: q.placement ? { placement: q.placement } : {}, orderBy: [{ placement: 'asc' }, { position: 'asc' }, { createdAt: 'desc' }] });
    const now = new Date();
    return rows.map((b) => ({ ...b, live: bannerIsLive(b, now) }));
  }

  create(dto: BannerDto) {
    return this.prisma.banner.create({ data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt) } });
  }

  async update(id: string, dto: UpdateBannerDto) {
    await this.get(id);
    return this.prisma.banner.update({ where: { id }, data: { ...dto, startsAt: toDate(dto.startsAt), endsAt: toDate(dto.endsAt), updatedAt: new Date() } });
  }

  async get(id: string) {
    const b = await this.prisma.banner.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Banner not found');
    return b;
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.banner.delete({ where: { id } });
  }
}
